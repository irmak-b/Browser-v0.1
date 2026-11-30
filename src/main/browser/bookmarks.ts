import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { BOOKMARK_LIMITS, BrowserFault, exactObject, type Bookmark, type BookmarkDraft, type DevelopmentIdentity } from '../../shared/contracts';
import { resolveInput } from './policy';

const MAX_BOOKMARKS = 500;
// Allow for JSON escaping of control characters and quotes in valid titles.
const MAX_FILE_BYTES = MAX_BOOKMARKS * (BOOKMARK_LIMITS.url + BOOKMARK_LIMITS.title * 6 + 100);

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
  list(identity: DevelopmentIdentity): Promise<Bookmark[]>;
  save(identity: DevelopmentIdentity, draft: BookmarkDraft, id?: string): Promise<Bookmark[]>;
  remove(identity: DevelopmentIdentity, id: string): Promise<Bookmark[]>;
}

export class LocalBookmarkStore implements BookmarkStore {
  private pending = Promise.resolve();

  constructor(private readonly directory: string) {}

  list(identity: DevelopmentIdentity) {
    return this.enqueue(() => this.read(this.path(identity)));
  }

  save(identity: DevelopmentIdentity, draft: BookmarkDraft, id?: string) {
    return this.mutate(identity, entries => {
      if (!id) {
        if (entries.length >= MAX_BOOKMARKS) throw new BrowserFault('INVALID_INPUT', '500 yer imi sınırına ulaşıldı.');
        return [{ id: randomUUID(), ...draft }, ...entries];
      }
      if (!entries.some(entry => entry.id === id)) throw missingBookmark();
      return entries.map(entry => entry.id === id ? { id, ...draft } : entry);
    });
  }

  remove(identity: DevelopmentIdentity, id: string) {
    return this.mutate(identity, entries => {
      const remaining = entries.filter(entry => entry.id !== id);
      if (remaining.length === entries.length) throw missingBookmark();
      return remaining;
    });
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

  private mutate(identity: DevelopmentIdentity, update: (entries: Bookmark[]) => Bookmark[]) {
    return this.enqueue(async () => {
      const path = this.path(identity);
      const next = update(await this.read(path));
      await this.write(path, next);
      return next;
    });
  }

  private async read(path: string): Promise<Bookmark[]> {
    try {
      const file = await open(path, 'r');
      try {
        if ((await file.stat()).size > MAX_FILE_BYTES) throw new Error('Bookmark file exceeds limit');
        const records: unknown = JSON.parse(await file.readFile('utf8'));
        if (!Array.isArray(records) || records.length > MAX_BOOKMARKS) throw new Error('Invalid bookmark list');
        const bookmarks = records.map(record => {
          const { id, title, url } = exactObject(record, ['id', 'title', 'url']);
          return { id: parseBookmarkId(id), ...parseBookmarkDraft({ title, url }) };
        });
        if (new Set(bookmarks.map(bookmark => bookmark.id)).size !== bookmarks.length) throw new Error('Duplicate bookmark ID');
        return bookmarks;
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw new BrowserFault('INTERNAL_ERROR', 'Yer imleri dosyası okunamadı.');
    }
  }

  private async write(path: string, records: Bookmark[]) {
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const temporary = join(this.directory, `${randomUUID()}.tmp`);
      const file = await open(temporary, 'wx', 0o600);
      try {
        try {
          await file.writeFile(JSON.stringify(records), 'utf8');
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
