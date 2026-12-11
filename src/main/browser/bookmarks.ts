import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { BOOKMARK_LIMITS, BrowserFault, exactObject, type Bookmark, type BookmarkDraft, type DevelopmentIdentity } from '../../shared/contracts';
import { CHARACTER_TYPES, isPersonaPreference, type CharacterType } from '../../shared/character';
import { missingStarterBookmarks } from '../../shared/starter-bookmarks';
import { resolveInput } from './policy';

const MAX_BOOKMARKS = 500;
// Allow for JSON escaping of control characters and quotes in valid titles.
const MAX_FILE_BYTES = MAX_BOOKMARKS * (BOOKMARK_LIMITS.url + BOOKMARK_LIMITS.title * 6 + 200);

interface BookmarkData {
  bookmarks: Bookmark[];
  started: CharacterType[];
}

export function parseBookmarkId(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)) {
    throw new BrowserFault('INVALID_INPUT', 'Yer imi kimliği geçersiz.');
  }
  return value;
}

export function parseBookmarkDraft(value: unknown): BookmarkDraft {
  const { title, url } = exactObject(value, ['title', 'url']);
  if (typeof title !== 'string' || !title.trim() || title.length > BOOKMARK_LIMITS.title ||
      typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
    throw new BrowserFault('INVALID_INPUT', 'Bir başlık ve http:// veya https:// ile başlayan adres girin.');
  }
  const address = resolveInput(url);
  if (address.length > BOOKMARK_LIMITS.url) throw new BrowserFault('INVALID_INPUT', 'Yer imi adresi çok uzun.');
  return { title: title.trim(), url: address };
}

export interface BookmarkStore {
  list(identity: DevelopmentIdentity, persona?: CharacterType): Promise<Bookmark[]>;
  save(identity: DevelopmentIdentity, draft: BookmarkDraft, id?: string): Promise<Bookmark[]>;
  remove(identity: DevelopmentIdentity, id: string): Promise<Bookmark[]>;
  addStarter(identity: DevelopmentIdentity, persona: CharacterType): Promise<Bookmark[]>;
}

export class LocalBookmarkStore implements BookmarkStore {
  private pending = Promise.resolve();

  constructor(private readonly directory: string) {}

  list(identity: DevelopmentIdentity, persona?: CharacterType) {
    return this.mutate(identity, data => {
      if (!persona || !data.started.length || data.started.includes(persona)) return data;
      return this.addPack(data, persona, false);
    });
  }

  save(identity: DevelopmentIdentity, draft: BookmarkDraft, id?: string) {
    return this.mutate(identity, data => {
      const entries = data.bookmarks;
      if (!id) {
        if (entries.length >= MAX_BOOKMARKS) throw new BrowserFault('INVALID_INPUT', '500 yer imi sınırına ulaşıldı.');
        return { ...data, bookmarks: [{ id: randomUUID(), ...draft }, ...entries] };
      }
      if (!entries.some(entry => entry.id === id)) throw missingBookmark();
      return { ...data, bookmarks: entries.map(entry => entry.id === id ? { ...entry, ...draft } : entry) };
    });
  }

  remove(identity: DevelopmentIdentity, id: string) {
    return this.mutate(identity, data => {
      const remaining = data.bookmarks.filter(entry => entry.id !== id);
      if (remaining.length === data.bookmarks.length) throw missingBookmark();
      return { ...data, bookmarks: remaining };
    });
  }

  addStarter(identity: DevelopmentIdentity, persona: CharacterType) {
    return this.mutate(identity, data => this.addPack(data, persona, true));
  }

  private addPack(data: BookmarkData, persona: CharacterType, explicit: boolean): BookmarkData {
    const missing = missingStarterBookmarks(persona, data.bookmarks);
    if (data.bookmarks.length + missing.length > MAX_BOOKMARKS) {
      if (!explicit) return data;
      throw new BrowserFault('INVALID_INPUT', 'Öneriler için yer açmak üzere birkaç yer imini silin. En fazla 500 yer imi saklanabilir.');
    }
    const alreadyStarted = data.started.includes(persona);
    if (alreadyStarted && !missing.length) return data;
    return {
      started: alreadyStarted ? data.started : [...data.started, persona],
      bookmarks: [...data.bookmarks, ...missing.map(entry => ({ id: randomUUID(), ...entry }))],
    };
  }

  flush() { return this.pending; }

  private path(identity: DevelopmentIdentity) {
    return join(this.directory, `${identity}.json`);
  }

  private enqueue<T>(action: () => Promise<T>) {
    const result = this.pending.then(action);
    this.pending = result.then(() => {}, () => {});
    return result;
  }

  private mutate(identity: DevelopmentIdentity, update: (data: BookmarkData) => BookmarkData) {
    return this.enqueue(async () => {
      const path = this.path(identity);
      const data = await this.read(path);
      const next = update(data);
      if (next !== data) await this.write(path, next);
      return next.bookmarks;
    });
  }

  private async read(path: string): Promise<BookmarkData> {
    try {
      const file = await open(path, 'r');
      try {
        if ((await file.stat()).size > MAX_FILE_BYTES) throw new Error('Bookmark file exceeds limit');
        const stored: unknown = JSON.parse(await file.readFile('utf8'));
        const legacy = Array.isArray(stored);
        const document = legacy ? { bookmarks: stored, started: [] } : exactObject(stored, ['bookmarks', 'started']);
        const { bookmarks: records, started } = document;
        if (!Array.isArray(records) || records.length > MAX_BOOKMARKS) throw new Error('Invalid bookmark list');
        const bookmarks = records.map(record => {
          const { id, title, url, starterId } = exactObject(record, ['id', 'title', 'url', 'starterId']);
          const bookmark = { id: parseBookmarkId(id), ...parseBookmarkDraft({ title, url }) };
          if (starterId === undefined) return bookmark;
          if (typeof starterId !== 'string' || !/^(?:cyber|developer|creational):[a-z0-9-]{1,48}$/.test(starterId)) {
            throw new Error('Invalid starter bookmark ID');
          }
          return { ...bookmark, starterId };
        });
        if (new Set(bookmarks.map(bookmark => bookmark.id)).size !== bookmarks.length) throw new Error('Duplicate bookmark ID');
        if (!Array.isArray(started) || !started.every(value => isPersonaPreference(value) && value !== 'default')
          || new Set(started).size !== started.length) throw new Error('Invalid starter bookmark history');
        // Old files didn't record a pack once all its entries were removed. Keep
        // missing entries opt-in when importing an older profile with suggestions.
        return { bookmarks, started: legacy && bookmarks.some(bookmark => 'starterId' in bookmark) ? [...CHARACTER_TYPES] : started };
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { bookmarks: [], started: [] };
      throw new BrowserFault('INTERNAL_ERROR', 'Yer imleri dosyası okunamadı.');
    }
  }

  private async write(path: string, data: BookmarkData) {
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const temporary = join(this.directory, `${randomUUID()}.tmp`);
      const file = await open(temporary, 'wx', 0o600);
      try {
        try {
          await file.writeFile(JSON.stringify(data), 'utf8');
          await file.sync();
        } finally {
          await file.close();
        }
        await rename(temporary, path);
      } finally {
        await rm(temporary, { force: true }).catch(() => {});
      }
    } catch {
      throw new BrowserFault('INTERNAL_ERROR', 'Yer imleri kaydedilemedi.');
    }
  }
}

function missingBookmark() {
  return new BrowserFault('INVALID_INPUT', 'Yer imi bu profilde bulunamadı.');
}
