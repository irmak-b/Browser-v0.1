import { useLayoutEffect, useRef } from 'react';
import { isThemePreference, type BrowserSnapshot, type CommandResult, type TabSnapshot } from '../../shared/contracts';
import { DatabasePanel } from './DatabasePanel';
import { VaultPanel } from './VaultPanel';
import { AccountPanel } from './AccountPanel';
import { BookmarksPanel } from './BookmarksPanel';
import { CHARACTER_TYPES, isPersonaPreference } from '../../shared/character';
import { THEMES } from '../theme/themes';
import { useCharacter } from '../theme/ThemeProvider';

const sections = [
  ['settings', 'Ayarlar'],
  ['account', 'Hesap ve eşitleme'],
  ['history', 'Geçmiş'],
  ['bookmarks', 'Yer imleri'],
  ['downloads', 'İndirmeler'],
  ['passwords', 'Parolalar'],
  ['extensions', 'Eklentiler'],
  ['database', 'Veritabanını gör'],
] as const;

export type BrowserToolsPage = 'menu' | (typeof sections)[number][0];
type PanelPage = Exclude<BrowserToolsPage, 'downloads'>;

interface Props {
  page: PanelPage;
  state: BrowserSnapshot | null;
  tab: TabSnapshot | undefined;
  selectPage(page: BrowserToolsPage): void;
  close(): void;
  openPage(url: string): void;
  onRetakePersona(): void;
  mascotHidden: boolean;
  onMascot(): void;
  command(action: () => Promise<CommandResult<unknown>>): Promise<void>;
}

export function BrowserToolsPanel({ page, state, tab, selectPage, close, openPage, onRetakePersona, mascotHidden, onMascot, command }: Props) {
  const { preference, localOnly, choose, saving, saveError } = useCharacter();
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pageTitle = page === 'menu' ? 'Tarayıcı menüsü' : sections.find(([id]) => id === page)?.[1];

  useLayoutEffect(() => {
    panel.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [page]);

  return <aside ref={panel} className="browser-tools" id="browser-tools-panel" aria-labelledby="browser-tools-title"
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }}>
    <div className="panel-heading">
      <h2 tabIndex={-1} ref={heading} id="browser-tools-title">{pageTitle}</h2>
      <button type="button" aria-label="Tarayıcı menüsünü kapat" onClick={close}>×</button>
    </div>
    {page !== 'menu' && <button type="button" className="tools-back" onClick={() => selectPage('menu')}>← Menüye dön</button>}
    {page === 'menu' && <nav className="tools-navigation" aria-label="Tarayıcı araçları">
      {sections.map(([id, label]) => <button type="button" key={id} onClick={() => selectPage(id)}>{label}<span aria-hidden="true">›</span></button>)}
      <button type="button" onClick={onMascot}>{mascotHidden ? 'Maskotu geri getir' : 'Maskot asistanı'}<span aria-hidden="true">›</span></button>
    </nav>}
    {page === 'settings' && <>
      <h3>Görünüm</h3>
      <div className="tools-settings">
        <label>Tema <select value={state?.themePreference ?? 'system'} disabled={!state} onChange={event => {
          const preference = event.currentTarget.value;
          if (isThemePreference(preference)) void command(() => window.browser.setThemePreference(preference));
        }}>
          <option value="system">Sistem</option>
          <option value="light">Açık</option>
          <option value="dark">Koyu</option>
        </select></label>
        <label>Persona <select value={preference ?? 'default'} disabled={saving} onChange={event => {
          const next = event.target.value;
          if (isPersonaPreference(next)) void choose(next);
        }}>
          <option value="default">Varsayılan</option>
          {CHARACTER_TYPES.map(character => <option key={character} value={character}>{THEMES[character].label}</option>)}
        </select></label>
        <button type="button" disabled={saving} onClick={onRetakePersona}>Anketi tekrar çöz</button>
        {localOnly && preference && <>
          <p role="status">Persona bu cihazda kaydedildi. Hesaba eşitlenemedi.</p>
          <button type="button" disabled={saving} onClick={() => void choose(preference)}>Eşitlemeyi tekrar dene</button>
        </>}
        {saveError && <p role="alert">{saveError}</p>}
      </div>
      <h3>Etkin site ve sekme</h3>
      {tab?.url ? <div className="tools-settings">
        {state?.adBlocking && <label><input type="checkbox" checked={state.adBlocking.enabled}
          onChange={event => void command(() => window.browser.setAdBlocking(tab.tabId, event.target.checked))} /> Reklam engelle</label>}
        <label><input type="checkbox" checked={!!tab.keepAwake}
          onChange={event => void command(() => window.browser.setTabKeepAwake(tab.tabId, event.target.checked))} /> Sekmeyi uyutma</label>
        <button type="button" disabled={!state?.sitePermissions?.decisions.length}
          onClick={() => void command(() => window.browser.resetSitePermissions(tab.tabId))}>Site izinlerini sıfırla</button>
      </div> : <p>Site ayarlarını görmek için bir web sayfası açın.</p>}
    </>}
    {page === 'account' && <AccountPanel openPage={openPage} />}
    {page === 'history' && <>
      <p>Bu oturumdaki ziyaretler. Uygulama kapanınca silinir.</p>
      {state?.history.entries.length ? <ol className="tools-list">
        {state.history.entries.map(entry => <li key={entry.eventId}>
          <button type="button" onClick={() => openPage(entry.url)}>
            <strong>{entry.title}</strong><span>{entry.url}</span>
          </button>
        </li>)}
      </ol> : <p>Henüz ziyaret kaydı yok.</p>}
      <AccountPanel historyOnly openPage={openPage} />
    </>}
    {page === 'bookmarks' && state && <BookmarksPanel contextEpoch={state.contextEpoch} tab={tab} openPage={openPage}
      persona={preference && preference !== 'default' ? preference : undefined} />}
    {page === 'passwords' && state && <VaultPanel contextEpoch={state.contextEpoch} onAccountPage={() => selectPage('account')} />}
    {page === 'extensions' && <>
      <p>Eklenti yükleme henüz desteklenmiyor. Electron, açılmış eklentiler için sınırlı API desteği sunar.</p>
      <p>Chrome Web Mağazası’ndan kurulum kullanılamıyor.</p>
    </>}
    {page === 'database' && <DatabasePanel />}
  </aside>;
}
