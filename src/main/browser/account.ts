import { randomUUID } from 'node:crypto';
import { BrowserFault, type AccountState, type AccountVisit, type Bookmark, type BookmarkDraft } from '../../shared/contracts';
import { parseBookmarkDraft, parseBookmarkId } from './bookmarks';
import type { PageVisit } from './history';
import { isPersonaPreference, type PersonaPreference } from '../../shared/character';
import type { EncryptedPayload, MasterPasswordRecord } from '../security/vault';

interface Session { email: string; token: string; expiresAt: number; signal: AbortController; refreshing?: Promise<void> }
type HistoryJob = { id: string; data: Pick<AccountVisit, 'url' | 'title' | 'at'> | Pick<AccountVisit, 'title'> };

export interface CloudVaultEntry {
  id: string;
  label: string;
  hint: string;
  payload: EncryptedPayload;
}

export interface CloudVaultState {
  masterRecord: MasterPasswordRecord | null;
  entries: CloudVaultEntry[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHex(value: unknown, length?: number): value is string {
  return typeof value === 'string' && (length === undefined || value.length === length)
    && value.length % 2 === 0 && /^[\da-f]+$/i.test(value);
}

function isVaultEntryId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

async function httpFailureDetail(response: Response): Promise<string> {
  const body = await response.clone().json().catch(() => null) as unknown;
  const details = isRecord(body)
    ? ['error', 'code', 'message'].flatMap(key => {
      const value = body[key];
      return typeof value === 'string' && value.trim() ? [value.trim().slice(0, 160)] : [];
    })
    : [];
  return `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}${details.length ? ` — ${details.join(' · ')}` : ''}`;
}

function isCloudVaultState(value: unknown): value is CloudVaultState {
  if (!isRecord(value) || !(value.masterRecord === null || (
    isRecord(value.masterRecord) && isHex(value.masterRecord.salt, 32) && isHex(value.masterRecord.keyHash, 64)
  )) || !Array.isArray(value.entries) || value.entries.length > 200) return false;
  return value.entries.every(entry => isRecord(entry) && isVaultEntryId(entry.id)
    && typeof entry.label === 'string' && !!entry.label && entry.label.length <= 256
    && typeof entry.hint === 'string' && !!entry.hint && entry.hint.length <= 16
    && isRecord(entry.payload) && entry.payload.version === 1
    && isHex(entry.payload.salt, 32) && isHex(entry.payload.iv, 24)
    && isHex(entry.payload.authTag, 32) && isHex(entry.payload.ciphertext)
    && entry.payload.ciphertext.length > 0 && entry.payload.ciphertext.length <= 32768);
}

export class SyncAccount {
  private readonly base: URL | null;
  private session?: Session;
  private generation = 0;
  private signup = false;
  private serviceError?: string;
  private statusChecked = false;
  private statusRequest?: Promise<void>;
  private enabled = false;
  private jobs: HistoryJob[] = [];
  private visits = new Set<string>();
  private running = false;
  private failed = false;
  private readonly sessionListeners = new Set<() => void>();
  private readonly stateListeners = new Set<() => void>();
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

  onSessionChanged(listener: () => void) {
    this.sessionListeners.add(listener);
    return () => this.sessionListeners.delete(listener);
  }

  onStateChanged(listener: () => void) {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  private notifySessionChanged() {
    for (const listener of this.sessionListeners) listener();
  }

  private notifyStateChanged() {
    for (const listener of this.stateListeners) listener();
  }

  snapshot(): AccountState {
    return { configured: !!this.base, signup: this.signup, email: this.session?.email ?? null, history: this.enabled,
      pending: this.jobs.length, historyError: this.failed };
  }

  async state() {
    if (this.base && !this.session && !this.statusChecked && !this.statusRequest) {
      this.statusRequest = (async () => {
        try {
          const data = await this.request('/status', { method: 'GET' });
          if (!isRecord(data) || typeof data.signup !== 'boolean') throw this.invalid('HTTP 200: /status yanıt şeması geçersiz.');
          this.signup = data.signup;
          this.serviceError = undefined;
        } catch (error) {
          this.signup = false;
          this.serviceError = error instanceof Error ? error.message : 'Hesap servisi yanıt vermedi.';
        } finally {
          this.statusChecked = true;
          this.statusRequest = undefined;
          this.notifyStateChanged();
        }
      })();
    }
    return { ...this.snapshot(), ...(this.serviceError ? { serviceError: this.serviceError } : {}) };
  }

  async enter(email: string, password: string, signup: boolean) {
    if (this.session) throw new BrowserFault('INVALID_INPUT', 'Başka bir hesaba geçmek için önce oturumu kapatın.');
    const generation = ++this.generation;
    const data = await this.request(signup ? '/auth/signup' : '/auth/login', { method: 'POST' }, { email, password });
    if (generation !== this.generation) throw new BrowserFault('OPERATION_CANCELLED', 'Oturum isteği iptal edildi.');
    if (!isRecord(data) || typeof data.email !== 'string' || data.email.length > 254
      || !/^[0-9a-f]{64}$/.test(String(data.token ?? ''))
      || typeof data.expiresAt !== 'string' || !Number.isFinite(Date.parse(data.expiresAt))) {
      throw this.invalid('HTTP 200: Kimlik doğrulama yanıtı email, token veya expiresAt alanlarını içermiyor.');
    }
    this.session = { email: data.email, token: String(data.token), expiresAt: Date.parse(data.expiresAt), signal: new AbortController() };
    this.serviceError = undefined;
    this.notifySessionChanged();
    return this.snapshot();
  }

  private reset() {
    this.generation++;
    this.session?.signal.abort();
    this.session = undefined;
    this.personaCache = undefined;
    this.stopHistory();
    this.notifySessionChanged();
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

  async vaultState(): Promise<CloudVaultState> {
    const state = await this.auth('/vault', 'GET');
    if (!isCloudVaultState(state)) throw this.invalid('HTTP 200: Parola kasası yanıt şeması geçersiz.');
    return state;
  }

  async setupVaultMaster(record: MasterPasswordRecord): Promise<void> {
    await this.auth('/vault/master', 'PUT', record);
  }

  async addVaultEntry(entry: Omit<CloudVaultEntry, 'id'>): Promise<Pick<CloudVaultEntry, 'id' | 'label' | 'hint'>> {
    const created = await this.auth('/vault/entries', 'POST', entry);
    if (!isRecord(created) || !isVaultEntryId(created.id) || created.label !== entry.label || created.hint !== entry.hint) {
      throw this.invalid('HTTP 201: Kasa kayıt yanıtı şeması geçersiz.');
    }
    return { id: created.id, label: created.label, hint: created.hint };
  }

  async deleteVaultEntry(id: string): Promise<void> {
    if (!isVaultEntryId(id)) throw new BrowserFault('INVALID_INPUT', 'Parola kaydı kimliği geçersiz.');
    await this.auth(`/vault/entries/${id}`, 'DELETE');
  }

  async listBookmarks(): Promise<Bookmark[]> {
    const records = await this.auth('/bookmarks', 'GET') as Bookmark[];
    if (!Array.isArray(records) || records.length > 500) throw this.invalid();
    return records.map(row => ({ id: parseBookmarkId(row?.id), ...parseBookmarkDraft({ title: row?.title, url: row?.url }) }));
  }

  async saveBookmark(draft: BookmarkDraft, id: string = randomUUID()) { await this.auth(`/bookmarks/${parseBookmarkId(id)}`, 'PUT', draft); }
  async removeBookmark(id: string) { await this.auth(`/bookmarks/${parseBookmarkId(id)}`, 'DELETE'); }

  private async auth(path: string, method: string, data?: object, signal?: AbortSignal) {
    const session = this.session;
    if (!session) throw new BrowserFault('UNAUTHORIZED', 'Önce hesabınıza giriş yapın.');
    await this.refreshSession(session);
    if (session !== this.session) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
    const response = await this.request(path, {
      method, headers: { Authorization: `Bearer ${session.token}` },
      signal: signal ? AbortSignal.any([signal, session.signal.signal]) : session.signal.signal,
    }, data, session);
    if (session !== this.session) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
    return response;
  }

  private invalid(detail = '') {
    return new BrowserFault('INTERNAL_ERROR', `Eşitleme servisi geçersiz veri döndürdü.${detail ? ` ${detail}` : ''}`);
  }

  private async refreshSession(session: Session) {
    if (session.expiresAt - Date.now() > 5 * 60_000) return;
    if (!session.refreshing) {
      session.refreshing = (async () => {
        const result = await this.request('/auth/refresh', {
          method: 'POST', headers: { Authorization: `Bearer ${session.token}` }, signal: session.signal.signal,
        }, undefined, session);
        if (!isRecord(result) || typeof result.email !== 'string' || result.email !== session.email
          || !/^[0-9a-f]{64}$/.test(String(result.token ?? ''))
          || typeof result.expiresAt !== 'string' || !Number.isFinite(Date.parse(result.expiresAt))) {
          throw this.invalid('HTTP 200: Oturum yenileme yanıtı şeması geçersiz.');
        }
        if (this.session !== session) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
        session.token = String(result.token);
        session.expiresAt = Date.parse(result.expiresAt);
      })().finally(() => { session.refreshing = undefined; });
    }
    await session.refreshing;
  }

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
      if (!result.ok) {
        const detail = await httpFailureDetail(result);
        if (result.status === 401) {
          if (session && this.session === session) this.reset();
          throw new BrowserFault('UNAUTHORIZED', `${session ? 'Hesap oturumu sona erdi.' : 'Giriş bilgileri geçersiz.'} ${detail}`);
        }
        if (result.status === 429) throw new BrowserFault('INTERNAL_ERROR', `Çok fazla istek gönderildi. ${detail}`);
        if (result.status === 400 || result.status === 409) throw new BrowserFault('INVALID_INPUT', detail);
        if (result.status === 403) throw new BrowserFault('POLICY_BLOCKED', detail);
        throw new BrowserFault('INTERNAL_ERROR', detail);
      }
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
      try { return JSON.parse(text + decoder.decode()); }
      catch { throw this.invalid(`HTTP ${result.status}: Yanıt geçerli JSON değil.`); }
    } catch (error) {
      if (error instanceof BrowserFault) throw error;
      if (session && (this.session !== session || session.signal.signal.aborted)) {
        throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
      }
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new BrowserFault('INTERNAL_ERROR', 'Hesap sunucusu zaman aşımına uğradı.');
      }
      throw new BrowserFault('INTERNAL_ERROR', 'Hesap sunucusuna ulaşılamadı. Ağ bağlantısını ve sunucu adresini kontrol edin.');
    }
  }
}