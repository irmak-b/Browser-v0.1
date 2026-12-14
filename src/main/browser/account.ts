import { randomUUID } from 'node:crypto';
import { BrowserFault, type AccountState, type AccountVisit, type Bookmark, type BookmarkDraft } from '../../shared/contracts';
import { parseBookmarkDraft, parseBookmarkId } from './bookmarks';
import type { PageVisit } from './history';
import { MASCOT_STREAM_TYPE } from '../../shared/mascot';
import { isPersonaPreference, type PersonaPreference } from '../../shared/character';

interface Session { email: string; token: string; signal: AbortController }
type HistoryJob = { id: string; data: Pick<AccountVisit, 'url' | 'title' | 'at'> | Pick<AccountVisit, 'title'> };

export class SyncAccount {
  private readonly base: URL | null;
  private session?: Session;
  private generation = 0;
  private signup = false;
  private enabled = false;
  private jobs: HistoryJob[] = [];
  private visits = new Set<string>();
  private running = false;
  private failed = false;
  private personaCache?: { session: Session; value: PersonaPreference | null };
  private historyAbort = new AbortController();

  constructor(endpoint: string | undefined, private readonly allowLoopback = false) {
    const url = URL.parse(endpoint ?? '');
    const loopback = this.allowLoopback && url?.protocol === 'http:' && url.hostname === '127.0.0.1';
    this.base = url && (url.protocol === 'https:' || loopback) && !url.username && !url.password && !url.search
      && !url.hash && url.pathname === '/' ? url : null;
  }

  get connected() { return !!this.session; }
  get epoch() { return this.generation; }

  snapshot(): AccountState {
    return { configured: !!this.base, signup: this.signup, email: this.session?.email ?? null, history: this.enabled,
      pending: this.jobs.length, historyError: this.failed };
  }

  async state() {
    if (this.base && !this.session) {
      const data = await this.request('/status', { method: 'GET' }).catch(() => null) as { signup?: unknown } | null;
      this.signup = data?.signup === true;
    }
    return this.snapshot();
  }

  async enter(email: string, password: string, signup: boolean) {
    if (this.session) throw new BrowserFault('INVALID_INPUT', 'Başka bir hesaba geçmek için önce oturumu kapatın.');
    const generation = ++this.generation;
    const data = await this.request(signup ? '/auth/signup' : '/auth/login', { method: 'POST' }, { email, password }) as Partial<Session> | null;
    if (generation !== this.generation) throw new BrowserFault('OPERATION_CANCELLED', 'Oturum isteği iptal edildi.');
    if (typeof data?.email !== 'string' || data.email.length > 254 || !/^[0-9a-f]{64}$/.test(data.token ?? '')) {
      throw new BrowserFault('INTERNAL_ERROR', 'Sunucu geçerli bir oturum döndürmedi.');
    }
    this.session = { email: data.email, token: data.token!, signal: new AbortController() };
    return this.snapshot();
  }

  private reset() {
    this.generation++;
    this.session?.signal.abort();
    this.session = undefined;
    this.personaCache = undefined;
    this.stopHistory();
  }

  async exit() {
    const token = this.session?.token;
    this.reset();
    if (token) await this.request('/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
    return this.snapshot();
  }

  dispose() { this.reset(); }

  private stopHistory() {
    this.historyAbort.abort();
    this.historyAbort = new AbortController();
    this.enabled = false;
    this.jobs = [];
    this.visits.clear();
    this.failed = false;
    this.running = false;
  }

  setHistory(enabled: boolean) {
    if (!this.session) throw new BrowserFault('UNAUTHORIZED', 'Önce hesabınıza giriş yapın.');
    if (!enabled) this.stopHistory();
    else this.enabled = true;
    return this.snapshot();
  }

  capture(visit: PageVisit) {
    if (!this.enabled || !this.session || visit.developmentFixture) return;
    if (this.jobs.length >= 100) { this.failed = true; return; }
    this.visits.add(visit.eventId);
    if (this.visits.size > 256) this.visits.delete(this.visits.values().next().value!);
    this.jobs.push({ id: visit.eventId, data: { url: visit.url, title: visit.title, at: visit.visitedAtUtc } });
    void this.pump();
  }

  metadata(id: string, title: string) {
    if (!this.enabled || !this.visits.has(id) || this.jobs.length >= 100) return;
    this.jobs.push({ id, data: { title } });
    void this.pump();
  }

  retryHistory() { this.failed = false; void this.pump(); return this.snapshot(); }

  private async pump() {
    if (this.running || this.failed || !this.enabled) return;
    this.running = true;
    const signal = this.historyAbort.signal;
    try {
      while (this.jobs.length && !signal.aborted) {
        const job = this.jobs[0]!;
        await this.auth(`/history/${job.id}`, 'url' in job.data ? 'PUT' : 'PATCH', job.data, signal);
        if (!signal.aborted) this.jobs.shift();
      }
    } catch { if (!signal.aborted) this.failed = true; }
    finally { if (!signal.aborted) this.running = false; }
  }

  async history() {
    const records = await this.auth('/history', 'GET') as AccountVisit[];
    if (!Array.isArray(records) || records.length > 100) throw this.invalid();
    return records.map(row => {
      const url = URL.parse(row?.url ?? '');
      if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash
        || typeof row.title !== 'string' || row.title.length > 512 || !Number.isFinite(Date.parse(row.at))) throw this.invalid();
      return { id: parseBookmarkId(row.id), title: row.title, url: url.href, at: row.at };
    });
  }

  async clearHistory() {
    this.stopHistory();
    await this.auth('/history', 'DELETE');
    return null;
  }

  async getPersona(): Promise<PersonaPreference | null> {
    const session = this.session;
    if (session && this.personaCache?.session === session) return this.personaCache.value;
    const data = await this.auth('/me/persona', 'GET') as { persona?: unknown } | null;
    const value = data?.persona ?? null;
    if (value !== null && !isPersonaPreference(value)) throw this.invalid();
    if (session && this.session === session) this.personaCache = { session, value: value as PersonaPreference | null };
    return value as PersonaPreference | null;
  }

  async setPersona(preference: PersonaPreference): Promise<PersonaPreference> {
    const session = this.session;
    const result = await this.auth('/me/persona', 'PUT', { persona: preference }) as { persona?: unknown } | null;
    if (result?.persona !== preference) throw this.invalid();
    if (session && this.session === session) this.personaCache = { session, value: preference };
    return preference;
  }

  async listBookmarks(): Promise<Bookmark[]> {
    const records = await this.auth('/bookmarks', 'GET') as Bookmark[];
    if (!Array.isArray(records) || records.length > 500) throw this.invalid();
    return records.map(row => ({ id: parseBookmarkId(row?.id), ...parseBookmarkDraft({ title: row?.title, url: row?.url }) }));
  }

  async saveBookmark(draft: BookmarkDraft, id: string = randomUUID()) { await this.auth(`/bookmarks/${parseBookmarkId(id)}`, 'PUT', draft); }
  async removeBookmark(id: string) { await this.auth(`/bookmarks/${parseBookmarkId(id)}`, 'DELETE'); }

  mascotRequest() {
    const base = this.base;
    if (!base) return undefined;
    const session = this.session;
    if (!session) throw new BrowserFault('UNAUTHORIZED', 'Maskotu kullanmak için ☰ → Hesap ve eşitleme bölümünden giriş yap.');
    return async (body: string, signal: AbortSignal) => {
      if (this.session !== session) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
      const response = await fetch(new URL('/api/v1/mascot/chat', base), {
        method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, session.signal.signal]), body,
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json', Accept: MASCOT_STREAM_TYPE },
      });
      if (response.status === 401) {
        void response.body?.cancel().catch(() => undefined);
        if (this.session === session) this.reset();
        throw new BrowserFault('UNAUTHORIZED', 'Hesap oturumun sona erdi. Maskotu kullanmak için yeniden giriş yap.');
      }
      return response;
    };
  }

  private async auth(path: string, method: string, data?: object, signal?: AbortSignal) {
    const session = this.session;
    if (!session) throw new BrowserFault('UNAUTHORIZED', 'Önce hesabınıza giriş yapın.');
    const response = await this.request(path, {
      method, headers: { Authorization: `Bearer ${session.token}` },
      signal: signal ? AbortSignal.any([signal, session.signal.signal]) : session.signal.signal,
    }, data, session);
    if (session !== this.session) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
    return response;
  }

  private invalid() { return new BrowserFault('INTERNAL_ERROR', 'Eşitleme servisi geçersiz veri döndürdü.'); }

  private async request(path: string, init: RequestInit, data?: object, session?: Session): Promise<unknown> {
    if (!this.base) throw new BrowserFault('INTERNAL_ERROR', 'Hesap sunucusu yapılandırılmadı.');
    try {
      const headers = new Headers(init.headers);
      if (data) headers.set('Content-Type', 'application/json');
      const timeout = AbortSignal.timeout(6000);
      const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
      const result = await fetch(new URL(`/api/v1${path}`, this.base), {
        ...init, headers, signal, redirect: 'error', body: data ? JSON.stringify(data) : undefined,
      });
      if (result.status === 401) {
        if (session && this.session === session) this.reset();
        throw new BrowserFault('UNAUTHORIZED', session ? 'Hesap oturumu sona erdi.' : 'Giriş bilgileri geçersiz.');
      }
      if (result.status === 429) throw new BrowserFault('INTERNAL_ERROR', 'Çok fazla istek gönderildi. Bir dakika sonra tekrar deneyin.');
      if (result.status === 409) throw new BrowserFault('INVALID_INPUT', 'İstek hesap durumu veya kayıt sınırı nedeniyle tamamlanamadı.');
      if (result.status === 400) throw new BrowserFault('INVALID_INPUT', 'Hesap bilgilerini ve alan sınırlarını kontrol edin.');
      if (result.status === 403) throw new BrowserFault('POLICY_BLOCKED', 'Sunucu bu işleme izin vermiyor.');
      if (!result.ok) throw this.invalid();
      if (result.status === 204) return null;
      const reader = result.body?.getReader();
      if (!reader) throw this.invalid();
      const decoder = new TextDecoder();
      let bytes = 0;
      let text = '';
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > 5_000_000) throw this.invalid();
          text += decoder.decode(chunk.value, { stream: true });
        }
      } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
      return JSON.parse(text + decoder.decode());
    } catch (error) {
      if (error instanceof BrowserFault) throw error;
      throw new BrowserFault('INTERNAL_ERROR', 'Hesap sunucusuna ulaşılamadı.');
    }
  }
}