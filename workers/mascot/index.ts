import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { MASCOT_REPLY_LIMIT, MASCOT_STREAM_TYPE, MASCOT_TOKEN, parseMascotMessages, type MascotMessage } from '../../src/shared/mascot';
import { isPersonaPreference } from '../../src/shared/character';
import { mascotPrompt } from './prompt';
import { streamReply } from './stream';
import { searchWikipedia } from './search';
import { parseResearchHits, researchDate, researchIntent, searchWeb } from '../../src/shared/mascot-web-search';

const ANSWER_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'mascot_answer',
    strict: true,
    schema: {
      type: 'object',
      properties: { answer: { type: 'string' }, source_ids: { type: 'array', items: { type: 'string' } } },
      required: ['answer', 'source_ids'],
      additionalProperties: false,
    },
  },
} as const;

interface Env {
  MASCOT_PUBLIC_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  MASCOT_ACCESS_TOKEN?: string;
  MASCOT_EXA_API_KEY?: string;
  MASCOT_RATE_LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> };
  AI: { run(model: string, input: {
    messages: ({ role: 'system'; content: string } | MascotMessage)[];
    max_completion_tokens: number;
    temperature: number;
    store: false;
    chat_template_kwargs: { enable_thinking: false };
    response_format: typeof ANSWER_FORMAT;
    stream: boolean;
  }): Promise<{ response?: unknown; choices?: { message?: { content?: unknown } }[] } | ReadableStream<Uint8Array>> };
}

const MODEL = '@cf/google/gemma-4-26b-a4b-it';

function json(body: object, status = 200, timing?: string) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (timing) headers.set('Server-Timing', timing);
  return Response.json(body, { status, headers });
}

async function readChat(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > 32_768) { await reader.cancel(); return null; }
    text += decoder.decode(chunk.value, { stream: true });
  }
  const body = JSON.parse(text + decoder.decode());
  const messages = parseMascotMessages(body?.messages);
  const persona: unknown = body?.persona === undefined ? 'default' : body.persona;
  const webSearch: unknown = body?.webSearch ?? false;
  if (!messages || !isPersonaPreference(persona) || typeof webSearch !== 'boolean') return null;
  const research = body?.research === undefined ? undefined : parseResearchHits(body.research);
  return { messages, persona, webSearch, research };
}

function parseAnswer(value: unknown) {
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  if (typeof parsed?.answer !== 'string' || !parsed.answer.trim() || !Array.isArray(parsed.source_ids)) return null;
  return { text: parsed.answer.trim().slice(0, MASCOT_REPLY_LIMIT), ids: new Set<unknown>(parsed.source_ids) };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const started = performance.now();
    const path = new URL(request.url).pathname;
    if (path !== '/chat' && path !== '/v1/chat') return json({ error: 'not_found' }, 404);
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (path === '/v1/chat') {
      // This route is public. Reject browser-originated requests, including cross-site forms.
      if (request.headers.has('Origin') || request.headers.has('Authorization') ||
          request.headers.get('X-Wizuard-Client') !== 'desktop') return json({ error: 'unsupported_client' }, 403);
      const ip = request.headers.get('CF-Connecting-IP');
      if (!ip || !env.MASCOT_PUBLIC_LIMIT) return json({ error: 'unavailable' }, 503);
      const client = await env.MASCOT_PUBLIC_LIMIT.limit({ key: ip }).catch(() => null);
      if (!client) return json({ error: 'rate_limiter_unavailable' }, 503);
      if (!client.success) return json({ error: 'rate_limited' }, 429);
    } else {
      const expected = env.MASCOT_ACCESS_TOKEN ?? '';
      const supplied = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
      if (!MASCOT_TOKEN.test(expected)) return json({ error: 'unavailable' }, 503);
      if (!supplied || !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) return json({ error: 'unauthorized' }, 401);
    }
    if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') return json({ error: 'unsupported_type' }, 415);
    const chat = await readChat(request).catch(() => null);
    if (!chat) return json({ error: 'invalid_messages' }, 400);
    const allowance = await env.MASCOT_RATE_LIMIT.limit({ key: 'mascot-demo' }).catch(() => null);
    if (!allowance) return json({ error: 'rate_limiter_unavailable' }, 503);
    if (!allowance.success) return json({ error: 'rate_limited' }, 429);
    try {
      const question = chat.messages.at(-1)!.content;
      const { current, explicit, factual, link } = researchIntent(question);
      const catalog = mascotPrompt(chat.persona, chat.messages);
      const shouldSearch = current || explicit || chat.webSearch || (factual && !catalog.ids.length);
      const date = current ? researchDate() : undefined;
      const webResults = shouldSearch ? (chat.research ?? await searchWeb(question, date, { apiKey: env.MASCOT_EXA_API_KEY })) : [];
      if (current && !webResults.length) return json({ text: 'Bu soru için güncel bir kaynağa erişemedim.', sourceIds: [] });
      if (link && !webResults.length) return json({ text: 'İstediğin bağlantıyı doğrulayamadım.', sourceIds: [] });
      const hits = webResults.length ? webResults : shouldSearch ? await searchWikipedia(question) : [];
      const { prompt, ids } = hits.length ? mascotPrompt(chat.persona, chat.messages, hits, date) : catalog;
      const toReply = (value: unknown) => {
        try {
          const parsed = parseAnswer(value);
          if (!parsed) return null;
          const cited = ids.filter(id => parsed.ids.has(id));
          const usedHits = hits.filter((_, index) => parsed.ids.has(`web-${index + 1}`));
          if (link && !usedHits.length) return { text: 'İstediğin bağlantıyı doğrulayamadım.', sourceIds: [] };
          if (current && !usedHits.length) return { text: 'Bulduğum kaynaklardan güncel bir yanıtı doğrulayamadım.', sourceIds: [],
            webSources: hits.map(({ summary: _summary, ...source }) => source) };
          const webSources = (usedHits.length ? usedHits : hits).map(({ summary: _summary, ...source }) => source);
          return { text: parsed.text, sourceIds: cited.length ? cited : ids.slice(0, 1), ...(webSources.length ? { webSources } : {}) };
        } catch { return null; }
      };
      const aiStarted = performance.now();
      const answer = await env.AI.run(MODEL, {
        messages: [{ role: 'system', content: prompt }, ...chat.messages],
        max_completion_tokens: 280,
        temperature: 0.2,
        store: false,
        chat_template_kwargs: { enable_thinking: false },
        response_format: ANSWER_FORMAT,
        stream: !current && !link && request.headers.get('Accept') === MASCOT_STREAM_TYPE,
      });
      const timing = () => {
        const now = performance.now();
        return { aiMs: Math.round(now - aiStarted), workerMs: Math.round(now - started) };
      };
      if (answer instanceof ReadableStream) return streamReply(answer, toReply, timing);
      const reply = toReply(answer.choices?.[0]?.message?.content ?? answer.response);
      if (!reply) return json({ error: 'invalid_answer' }, 502);
      const { aiMs, workerMs } = timing();
      return json(reply, 200, `ai;dur=${aiMs}, worker;dur=${workerMs}`);
    } catch (error) {
      const failure = error as { code?: unknown; message?: unknown } | null;
      const code = String(failure?.code ?? '').match(/^\d{4}$/)?.[0]
        ?? (typeof failure?.message === 'string' ? failure.message.match(/\b[345]\d{3}\b/)?.[0] : undefined);
      if (code === '3036') return json({ error: 'daily_quota' }, 429);
      return json({ error: 'model_unavailable', provider_code: code }, 502);
    }
  },
};
