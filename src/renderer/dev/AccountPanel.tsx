import { useEffect, useState, type FormEvent } from 'react';
import type { AccountState, AccountVisit, CommandResult } from '../../shared/contracts';
import { useCharacter } from '../theme/ThemeProvider';

export function AccountPanel({ historyOnly = false, openPage }: { historyOnly?: boolean; openPage(url: string): void }) {
  const { reload } = useCharacter();
  const [account, setAccount] = useState<AccountState>();
  const [visits, setVisits] = useState<AccountVisit[]>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [signup, setSignup] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    let mounted = true;
    let generation = 0;
    const loadAccount = async () => {
      const current = ++generation;
      setAccount(undefined);
      setVisits(undefined);
      setNotice('');
      try {
        const result = await window.browser.getAccount();
        if (!mounted || current !== generation) return;
        if (result.ok) {
          setAccount(result.data);
          if (result.data.serviceError) setNotice(result.data.serviceError);
          if (historyOnly && result.data.email) {
            const list = await window.browser.listAccountHistory();
            if (!mounted || current !== generation) return;
            if (list.ok) setVisits(list.data);
            else setNotice(list.message);
          }
        } else {
          setNotice(result.message);
        }
      } catch {
        if (mounted && current === generation) setNotice('Hesap durumu alınamadı.');
      }
    };
    const unsubscribe = window.browser.onAccountChanged(() => { void loadAccount(); });
    void loadAccount();
    return () => { mounted = false; generation++; unsubscribe(); };
  }, [historyOnly]);

  async function request(action: () => Promise<CommandResult<AccountState>>, refreshLook = false) {
    setBusy(true);
    setNotice('');
    try {
      const result = await action();
      if (result.ok) { setAccount(result.data); if (refreshLook) reload(); }
      else setNotice(result.message);
    } catch { setNotice('Hesap işlemi tamamlanamadı.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') ?? '');
    const password = String(data.get('password') ?? '');
    form.reset();
    void request(() => window.browser.enterAccount(email, password, signup), true);
  }

  async function clear() {
    setBusy(true);
    setNotice('');
    try {
      const result = await window.browser.clearAccountHistory();
      if (result.ok) { setVisits([]); setConfirmClear(false); }
      else setNotice(result.message);
    } catch { setNotice('Hesap geçmişi temizlenemedi.'); }
    finally { setBusy(false); }
  }

  return <>
    {historyOnly ? account?.email && <section aria-label="Hesap geçmişi">
      <h3>Hesap geçmişi</h3>
      {visits && (visits.length ? <ol className="tools-list">
        {visits.map(row => <li key={row.id}><button type="button" onClick={() => openPage(row.url)}>
          <strong>{row.title || row.url}</strong><span>{row.url}</span>
        </button></li>)}
      </ol> : <p>Hesap geçmişi boş.</p>)}
      {confirmClear ? <div className="bookmark-actions">
        <button type="button" disabled={busy} onClick={() => void clear()}>Sil ve geçmiş eşitlemesini kapat</button>
        <button type="button" disabled={busy} onClick={() => setConfirmClear(false)}>Vazgeç</button>
      </div> : <button type="button" className="tools-action" disabled={!visits?.length} onClick={() => setConfirmClear(true)}>Hesap geçmişini temizle</button>}
    </section> : account && (account.configured ? account.email ? <>
      <p>{account.email}</p>
      <p>Yer imi menüsü bu hesabın kayıtlarını gösterir. Cihazdaki kişisel kayıtlarını oturumu kapatınca görebilirsin.</p>
      <div className="tools-settings">
        <label><input type="checkbox" disabled={busy} checked={account.history}
          onChange={event => { const on = event.currentTarget.checked; void request(() => window.browser.setAccountHistory(on)); }} /> Yeni ziyaretleri eşitle</label>
        {account.historyError && <button type="button" disabled={busy} onClick={() => void request(window.browser.retryAccountHistory)}>Geçmiş eşitlemesini tekrar dene</button>}
        <button type="button" disabled={busy} onClick={() => void request(window.browser.leaveAccount, true)}>Oturumu kapat</button>
      </div>
    </> : <form className="tools-form" onSubmit={submit} autoComplete="off">
      <label>E-posta <input name="email" type="email" maxLength={254} required disabled={busy} /></label>
      <label>Hesap parolası <input name="password" type="password" minLength={signup ? 12 : undefined} maxLength={512}
        autoComplete={signup ? 'new-password' : 'current-password'} required disabled={busy} /></label>
      <button type="submit" disabled={busy}>{signup ? 'Hesap oluştur' : 'Giriş yap'}</button>
      <button type="button" disabled={busy} onClick={() => setSignup(selected => !selected)}>
        {signup ? 'Girişe dön' : 'Yeni hesap'}
      </button>
      {signup && !account.signup && <p>Sunucuda hesap açma kapalı görünüyor. Hesap oluşturma reddedilebilir.</p>}
    </form> : <p>Hesap sunucusu yapılandırılmadı.</p>)}
    {notice && <p role="status">{notice}</p>}
  </>;
}