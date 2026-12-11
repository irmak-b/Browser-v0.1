import { mascotLines, parseMascotWebSources, type MascotWebSource } from './mascot';

export interface SearchHit extends MascotWebSource { summary: string }

export function researchIntent(question: string) {
  const text = question.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
  const creative = /\b(?:hikaye|oyku|masal|siir|espri|saka|metin|e[- ]posta|kod)\s+(?:yaz\w*|uret\w*|olustur\w*)\b/.test(text);
  const current = !creative && /\b(?:guncel\w*|bugun\w*|yarin|son dakika|son durum\w*|en son|su an\w*|fiyati|doviz|hava (?:nasil|durumu)|weather|last night|latest|current|today|tomorrow)\b/.test(text);
  const link = /\b(?:link\w*|baglanti\w*|adres\w*|url\w*)\s+(?:bana\s+)?(?:ver\w*|at\w*|bul\w*|goster\w*|paylas\w*|yolla\w*|lazim|nerede|nedir|ne)\b|\b(?:hesab\w*|profil\w*|sitesi)\s+(?:nerede|hangisi)\b|\b(?:send|share|find|give)\b[^.!?]{0,45}\b(?:link|url)\b/.test(text);
  const explicit = link || /\b(?:arastir\w*|internette\w*|webde\w*|web'de|kaynak(?:lar)?\s+(?:bul|ver|goster)|look up|search the web|find sources)\b/.test(text);
  const factual = !creative && /\b(?:nedir|kimdir|nelerdir|nerede|nereden|ne zaman|ne demek|ne anlama gelir|nasil calisir|nasildir|what (?:is|are)|who (?:is|was|were))\b/.test(text);
  return { current, explicit, factual, link };
}

export function researchDate() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', dateStyle: 'short' }).format(new Date());
}

export function cleanSearchText(text: unknown, limit: number) {
  return typeof text === 'string' ? text.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|#39);/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) : '';
}

export function parseResearchHits(results: unknown): SearchHit[] {
  if (!Array.isArray(results)) return [];
  const hits = results.slice(0, 3).flatMap(value => {
    const [source] = parseMascotWebSources([{ title: value?.title, url: value?.url, kind: 'web' }]);
    const summary = cleanSearchText(value?.summary, 770);
    return source && summary ? [{ ...source, summary }] : [];
  });
  return [...new Map(hits.map(hit => [hit.url, hit])).values()];
}

function exaResults(message: unknown): SearchHit[] {
  const packet = message as { jsonrpc?: string; id?: number; result?: { isError?: boolean; content?: { type: string; text?: string }[] } } | null;
  if (packet?.jsonrpc !== '2.0' || packet.id !== 1 || packet.result?.isError || !Array.isArray(packet.result?.content)) return [];
  const candidates = packet.result.content.slice(0, 3).flatMap(item => {
    if (item?.type !== 'text' || typeof item.text !== 'string') return [];
    return item.text.split(/\r?\n\r?\n---\r?\n\r?\n(?=Title:)/).slice(0, 3).flatMap(block => {
      const fields = /^Title: ([^\r\n]+)\r?\nURL: ([^\r\n]+)\r?\n(?:Published: ([^\r\n]+)\r?\n)?[\s\S]*?^Highlights:\r?\n([\s\S]*)/m.exec(block);
      if (!fields) return [];
      const [, title, url, published, highlights] = fields;
      const summary = cleanSearchText(highlights, 750);
      const [source] = parseMascotWebSources([{ title: cleanSearchText(title, 160), url: url?.trim(), kind: 'web' }]);
      if (!source || !summary) return [];
      const date = /^\d{4}-\d{2}-\d{2}/.exec(published ?? '')?.[0];
      return [{ ...source, summary: date ? `${date}: ${summary}` : summary }];
    });
  });
  return [...new Map(candidates.map(hit => [hit.url, hit])).values()].slice(0, 3);
}

export async function searchWeb(question: string, date?: string, options?: { apiKey?: string; signal?: AbortSignal }): Promise<SearchHit[]> {
  try {
    const timeout = AbortSignal.timeout(5500);
    const signal = options?.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
    const query = question.trim().slice(0, 400);
    const response = await fetch('https://mcp.exa.ai/mcp?tools=web_search_exa', {
      method: 'POST', redirect: 'manual', signal,
      headers: { 'Accept': 'application/json, text/event-stream', 'Content-Type': 'application/json', ...(options?.apiKey ? { 'x-api-key': options.apiKey } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
        name: 'web_search_exa', arguments: { query: date ? `${query} (bugünün tarihi: ${date})` : query, numResults: 3,
          objective: date ? `Find primary sources that answer the question with data current for ${date}. Prefer dated evidence and disregard older results.`
            : researchIntent(question).link ? 'Find the direct, official page requested. For a profile match the full handle exactly and exclude similar names.'
              : 'Find primary or authoritative sources with specific facts that answer the question.' },
      } }),
    });
    if (!response.ok || !response.body) return [];
    const sse = response.headers.get('Content-Type')?.startsWith('text/event-stream');
    if (sse) {
      for await (const line of mascotLines(response.body, signal)) {
        if (line.startsWith('data:')) return exaResults(JSON.parse(line.slice(5)));
      }
      return [];
    }
    const chunks: string[] = [];
    for await (const line of mascotLines(response.body, signal)) chunks.push(line);
    return exaResults(JSON.parse(chunks.join('\n')));
  } catch { return []; }
}
