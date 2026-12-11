import type { MascotSourceId } from './mascot-sources';
import type { PersonaPreference } from './character';
import type { CommandResult, DevelopmentTheme } from './contracts';

export interface MascotAnchor { x: number; top: number; bottom: number }
export interface MascotPlacement { edge: 'top' | 'bottom' | 'left' | 'right'; tail: number }
export interface MascotPopupApi {
  appearance(): Promise<CommandResult<{ persona: PersonaPreference; theme: DevelopmentTheme; placement: MascotPlacement }>>;
  onPlacement(callback: (placement: MascotPlacement) => void): () => void;
  conversation(): Promise<CommandResult<MascotConversation>>;
  onConversation(callback: (conversation: MascotConversation) => void): () => void;
  askMascot(question: string): Promise<CommandResult<null>>;
  onMascotProgress(callback: (id: string, text: string) => void): () => void;
  resetConversation(): Promise<CommandResult<null>>;
  openSource(id: string): Promise<CommandResult<unknown>>;
  close(): void;
}

export interface MascotMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface MascotReply {
  text: string;
  sourceIds: MascotSourceId[];
  webSources?: MascotWebSource[];
}

export interface MascotTurn { id: string; question: string; reply?: MascotReply; error?: string }
export interface MascotConversation { turns: MascotTurn[]; preview: string }

export interface MascotWebSource { title: string; url: string; kind?: 'web' }

function allowedSource(url: URL, kind: unknown) {
  if (kind === 'web') return /^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(url.hostname)
    && !/\.(?:local|localhost|internal|invalid|test|example|onion|home|arpa)$/.test(url.hostname);
  return kind === undefined && ['tr.wikipedia.org', 'en.wikipedia.org'].includes(url.hostname)
    && !url.search && !url.hash && url.pathname.startsWith('/wiki/') && url.pathname.length > 6;
}

export function parseMascotWebSources(value: unknown): MascotWebSource[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const sources: MascotWebSource[] = [];
  for (const candidate of value.slice(0, 6)) {
    if (typeof candidate?.title !== 'string' || !candidate.title.trim() || candidate.title.length > 160
      || /[\u0000-\u001f\u007f]/.test(candidate.title) || typeof candidate.url !== 'string' || candidate.url.length > 512) continue;
    const url = URL.parse(candidate.url);
    if (!url || url.protocol !== 'https:' || url.port || url.username || url.password
      || !allowedSource(url, candidate.kind) || seen.has(url.href)) continue;
    seen.add(url.href);
    sources.push({ title: candidate.title.trim(), url: url.href, ...(candidate.kind ? { kind: candidate.kind } : {}) });
    if (sources.length === 3) break;
  }
  return sources;
}

export const MASCOT_HISTORY_LIMIT = 7;
export const MASCOT_QUESTION_LIMIT = 1000;
export const MASCOT_REPLY_LIMIT = 2000;
export const MASCOT_TOKEN = /^[a-f0-9]{64}$/i;
export const MASCOT_STREAM_TYPE = 'application/x-ndjson';

export async function* mascotLines(stream: ReadableStream<Uint8Array>, signal?: AbortSignal) {
  const reader = stream.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  const decoder = new TextDecoder();
  let bytes = 0;
  let remaining = '';
  let complete = false;
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  try {
    while (!signal?.aborted) {
      const chunk = await reader.read();
      if (chunk.done) { complete = true; break; }
      bytes += chunk.value.byteLength;
      if (bytes > 524_288) throw new Error('Maskot yanıtı sınırı aştı.');
      const lines = (remaining + decoder.decode(chunk.value, { stream: true })).split('\n');
      remaining = lines.pop()!;
      for (const line of lines) if (line.trim()) yield line.trim();
    }
    const tail = (remaining + decoder.decode()).trim();
    if (complete && tail && !signal?.aborted) yield tail;
  } finally {
    signal?.removeEventListener('abort', cancel);
    if (!complete) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export function parseMascotMessages(value: unknown): MascotMessage[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MASCOT_HISTORY_LIMIT || value.length % 2 !== 1) return null;
  const messages: MascotMessage[] = [];
  for (const [index, item] of value.entries()) {
    const role = index % 2 === 0 ? 'user' : 'assistant';
    const limit = role === 'user' ? MASCOT_QUESTION_LIMIT : MASCOT_REPLY_LIMIT;
    if (!item || typeof item !== 'object' || item.role !== role || typeof item.content !== 'string'
      || item.content.length > limit || !item.content.trim()) return null;
    messages.push({ role, content: item.content.trim() });
  }
  return messages;
}
