import { dialog, type BrowserWindow, type WebContents } from 'electron';
import type { DevelopmentIdentity } from '../../shared/contracts';
import type { CredentialVault } from './vault';

export interface PasswordOwner { epoch: string; identity: DevelopmentIdentity }

interface Candidate extends PasswordOwner {
  origin: string;
  action: string;
  username: string;
  flow: 'login' | 'signup';
  sealed: Promise<string | null>;
  started: boolean;
  committed: boolean;
  timer: ReturnType<typeof setTimeout>;
}

export class PasswordCapture {
  private prompting = false;
  constructor(readonly preload: string, private readonly vault: CredentialVault, private readonly window: BrowserWindow) {}

  attach(wc: WebContents, owner: () => PasswordOwner | null) {
    let candidate: Candidate | undefined;
    const clear = () => { if (candidate) clearTimeout(candidate.timer); candidate = undefined; };
    wc.ipc.on('site:credential-submitted', (event, value: unknown) => {
      const context = owner();
      const page = URL.parse(event.senderFrame?.url ?? '');
      if (!context || !this.vault.available || !page || page.protocol !== 'https:' || event.senderFrame !== wc.mainFrame) return;
      const data = value as { action?: unknown; username?: unknown; password?: unknown; flow?: unknown } | null;
      const action = typeof data?.action === 'string' && data.action.length <= 8192 ? URL.parse(data.action) : null;
      if (!action || action.origin !== page.origin || action.username || action.password
        || typeof data?.username !== 'string' || !data.username.trim() || data.username.length > 254
        || /[\u0000-\u001f\u007f]/.test(data.username) || typeof data.password !== 'string' || !data.password || data.password.length > 1024
        || (data.flow !== 'login' && data.flow !== 'signup')) return;
      clear();
      action.hash = '';
      const sealed = this.vault.seal(data.password).catch(() => null);
      const timer = setTimeout(clear, 12_000);
      timer.unref();
      candidate = { ...context, origin: page.origin, action: action.href, username: data.username.trim(),
        flow: data.flow, sealed, timer, started: false, committed: false };
    });
    wc.on('did-start-navigation', details => {
      if (!candidate || !details.isMainFrame || details.isSameDocument) return;
      const url = URL.parse(details.url);
      if (url) url.hash = '';
      if (candidate.started || url?.href !== candidate.action) clear();
      else candidate.started = true;
    });
    wc.on('did-redirect-navigation', details => {
      if (candidate && details.isMainFrame && URL.parse(details.url)?.origin !== candidate.origin) clear();
    });
    wc.on('did-navigate', (_event, url, code) => {
      if (!candidate?.started || URL.parse(url)?.origin !== candidate.origin || code < 200 || code >= 300) clear();
      else candidate.committed = true;
    });
    wc.on('did-finish-load', () => {
      const entry = candidate;
      if (!entry?.committed) return;
      const url = wc.getURL();
      clear();
      void this.confirm(wc, entry, url, owner).catch(() => {});
    });
    wc.on('did-fail-load', (_event, _code, _text, _url, main) => { if (main) clear(); });
    wc.on('render-process-gone', clear);
    wc.once('destroyed', clear);
  }

  private async confirm(wc: WebContents, entry: Candidate, url: string, owner: () => PasswordOwner | null) {
    const owns = () => !wc.isDestroyed() && wc.getURL() === url && owner()?.epoch === entry.epoch;
    if (!owns() || this.prompting || this.window.isDestroyed() || !this.window.isFocused()) return;
    const passwordFormStillVisible = await wc.executeJavaScriptInIsolatedWorld(1004, [{ code:
      `Array.from(document.querySelectorAll('input[type=password]')).some(field =>
        field.getClientRects().length && getComputedStyle(field).visibility === 'visible'
        && (${JSON.stringify(entry.flow)} !== 'signup'
          || field.autocomplete.toLowerCase().split(/\\s+/).includes('new-password')))`,
    }]);
    const sealed = await entry.sealed;
    if (passwordFormStillVisible !== false || !sealed || !owns() || await this.vault.isSame(entry.identity, entry.origin, entry.username, sealed)
      || !owns() || this.prompting || !this.window.isFocused()) return;
    this.prompting = true;
    try {
      const choice = await dialog.showMessageBox(this.window, {
        type: 'question', message: 'Parola kaydedilsin mi?', detail: `${entry.origin}\nOnaylarsanız bu cihazın şifreli kasasına kaydedilir.`,
        buttons: ['Şimdi değil', 'Kaydet'], defaultId: 0, cancelId: 0, noLink: true,
      });
      if (choice.response === 1 && owns()) await this.vault.save(entry.identity, entry.origin, entry.username, sealed);
    } finally { this.prompting = false; }
  }
}
