import { useEffect, useState, type FormEvent } from 'react';
import { BOOKMARK_LIMITS, type Bookmark, type BookmarkDraft, type CommandResult, type TabSnapshot } from '../../shared/contracts';
import type { CharacterType } from '../../shared/character';
import { missingStarterBookmarks } from '../../shared/starter-bookmarks';

interface Props {
  contextEpoch: string;
  tab: TabSnapshot | undefined;
  persona?: CharacterType;
  openPage(url: string): void;
}

type Editor = BookmarkDraft & { id?: string };

export function BookmarksPanel({ contextEpoch, tab, persona, openPage }: Props) {
  const [bookmarks, setBookmarks] = useState<Bookmark[] | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const locked = busy || editor !== null || confirmation !== null;
  const personal = bookmarks?.filter(bookmark => !bookmark.starterId) ?? [];
  const starters = persona ? bookmarks?.filter(bookmark => bookmark.starterId?.startsWith(`${persona}:`)) ?? [] : [];
  const canAddStarters = !!(bookmarks && persona && missingStarterBookmarks(persona, bookmarks).length);

  useEffect(() => {
    let active = true;
    void window.browser.listBookmarks(contextEpoch).then(result => {
      if (!active || result.contextEpoch !== contextEpoch) return;
      if (result.ok) setBookmarks(result.data);
      else setNotice(result.message);
    }).catch(() => { if (active) setNotice('Yer imleri alınamadı.'); });
    return () => { active = false; };
  }, [contextEpoch, loadAttempt, persona]);

  async function change(action: () => Promise<CommandResult<Bookmark[]>>, message: string) {
    setBusy(true);
    setNotice('');
    try {
      const result = await action();
      if (result.contextEpoch !== contextEpoch) return;
      if (!result.ok) {
        setNotice(result.message);
        return;
      }
      setBookmarks(result.data);
      setEditor(null);
      setConfirmation(null);
      setNotice(message);
    } catch {
      setNotice('Yer imi işlemi tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const data = new FormData(event.currentTarget);
    const draft = { title: String(data.get('title') ?? ''), url: String(data.get('url') ?? '') };
    void change(() => window.browser.saveBookmark(contextEpoch, draft, editor.id),
      editor.id ? 'Yer imi güncellendi.' : 'Yer imi eklendi.');
  }

  function bookmarkList(entries: Bookmark[]) {
    return <ul className="tools-list bookmark-list">
      {entries.map(bookmark => <li key={bookmark.id} className="bookmark-row">
        <button type="button" className="bookmark-open" aria-label={`Aç: ${bookmark.title}`} aria-keyshortcuts="F2"
          title={`${bookmark.title}\n${bookmark.url}\nDüzenlemek için sağ tık veya F2`}
          disabled={locked} onClick={() => openPage(bookmark.url)} onContextMenu={event => {
            event.preventDefault();
            if (!locked) { setNotice(''); setEditor(bookmark); }
          }} onKeyDown={event => {
            if (event.key !== 'F2' || locked) return;
            event.preventDefault();
            setNotice('');
            setEditor(bookmark);
          }}>
          <strong>{bookmark.title}</strong>
        </button>
        {confirmation === bookmark.id
          ? <>
            <button type="button" className="bookmark-remove-confirm" aria-label="Silmeyi onayla" disabled={busy}
              onClick={() => void change(() => window.browser.removeBookmark(contextEpoch, bookmark.id), 'Yer imi silindi.')}>Sil</button>
            <button type="button" disabled={busy} onClick={() => { setConfirmation(null); setNotice(''); }}>Vazgeç</button>
          </>
          : <button type="button" aria-label={`Sil: ${bookmark.title}`} disabled={locked}
            onClick={() => { setNotice(''); setConfirmation(bookmark.id); }}>Sil</button>}
      </li>)}
    </ul>;
  }

  return <>
    <div className="bookmark-actions">
      <button type="button" className="tools-action" disabled={!bookmarks || locked}
        onClick={() => {
          setNotice('');
          setEditor({ title: tab?.url ? tab.title.slice(0, BOOKMARK_LIMITS.title) : '', url: tab?.url ?? '' });
        }}>Yer imi ekle</button>
    </div>
    {bookmarks?.length === 0 && <p>Henüz yer imi yok.</p>}
    {bookmarks === null && (notice
      ? <button type="button" className="tools-action" onClick={() => { setNotice(''); setLoadAttempt(attempt => attempt + 1); }}>Yeniden dene</button>
      : <p role="status">Yer imleri yükleniyor…</p>)}
    {editor && <form className="tools-form" aria-label={editor.id ? 'Yer imini düzenle' : 'Yeni yer imi'} onSubmit={save} autoComplete="off">
      <label>Başlık <input name="title" autoFocus disabled={busy} defaultValue={editor.title} maxLength={BOOKMARK_LIMITS.title} required /></label>
      <label>Web adresi <input name="url" type="url" disabled={busy} defaultValue={editor.url} placeholder="https://"
        maxLength={BOOKMARK_LIMITS.url} required /></label>
      <div className="bookmark-actions">
        <button type="submit" disabled={busy}>Kaydet</button>
        <button type="button" disabled={busy} onClick={() => { setEditor(null); setNotice(''); }}>Vazgeç</button>
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {personal.length > 0 && bookmarkList(personal)}
    {(starters.length > 0 || canAddStarters) && <section aria-labelledby="starter-bookmarks-heading">
      <h3 id="starter-bookmarks-heading">Başlangıç önerileri</h3>
      {canAddStarters && persona && <button type="button" className="tools-action" disabled={locked}
        onClick={() => void change(() => window.browser.addStarterBookmarks(contextEpoch, persona), 'Başlangıç önerileri eklendi.')}>
        Eksik önerileri ekle
      </button>}
      {starters.length > 0 && bookmarkList(starters)}
    </section>}
  </>;
}
