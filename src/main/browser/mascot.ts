import { BrowserFault } from '../../shared/contracts';
import type { PersonaPreference } from '../../shared/character';
import { MASCOT_REPLY_LIMIT, MASCOT_STREAM_TYPE, MASCOT_TOKEN, mascotLines, parseMascotWebSources, type MascotMessage, type MascotReply } from '../../shared/mascot';
import { isMascotSourceId } from '../../shared/mascot-sources';
import { researchDate, researchIntent, searchWeb } from '../../shared/mascot-web-search';

function parseReply(result: { text?: unknown; sourceIds?: unknown; webSources?: unknown } | null): MascotReply {
  if (typeof result?.text !== 'string' || !result.text.trim() || result.text.length > MASCOT_REPLY_LIMIT) {
    throw new BrowserFault('INTERNAL_ERROR', 'Asistandan geçerli bir yanıt gelmedi.');
  }
  const sourceIds = Array.isArray(result.sourceIds) ? [...new Set(result.sourceIds.filter(isMascotSourceId))].slice(0, 3) : [];
  const webSources = parseMascotWebSources(result.webSources);
  return { text: result.text.trim(), sourceIds, ...(webSources.length ? { webSources } : {}) };
}

function privateDemoRequest() {
  const url = URL.parse(process.env.BROWSER_CORE_MASCOT_URL ?? '');
  const token = process.env.BROWSER_CORE_MASCOT_TOKEN ?? '';
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
    || url.pathname !== '/' || !MASCOT_TOKEN.test(token)) {
    throw new BrowserFault('INTERNAL_ERROR', 'Maskotu kullanmak için ekip sunucusunun bağlantısı yapılandırılmalı.');
  }
  return (body: string, signal: AbortSignal) => fetch(new URL('/chat', url), {
    method: 'POST', redirect: 'error', signal, body,
    headers: { 'Content-Type': 'application/json', Accept: MASCOT_STREAM_TYPE, Authorization: `Bearer ${token}` },
  });
}

export async function askMascot(messages: MascotMessage[], persona: PersonaPreference, cancellation: AbortSignal,
  showPreview: (text: string) => void, request?: (body: string, signal: AbortSignal) => Promise<Response>): Promise<MascotReply> {
  const send = request ?? privateDemoRequest();

  const timeout = AbortSignal.timeout(30_000);
  const signal = AbortSignal.any([cancellation, timeout]);
  try {
    const question = messages.at(-1)!.content;
    const { current, explicit } = researchIntent(question);
    const research = current || explicit ? await searchWeb(question, current ? researchDate() : undefined, { signal }) : undefined;
    signal.throwIfAborted();
    const response = await send(JSON.stringify({ messages, persona, ...(research?.length ? { research } : {}) }), signal);
    if (response.status === 429) {
      const limit = await response.json().catch(() => null);
      const message = limit?.error === 'daily_quota'
        ? 'Cloudflare’ın bugünkü ücretsiz AI kotası doldu. Kota yenilendiğinde tekrar dene.'
        : 'Asistanın kullanım sınırına ulaşıldı. Bir dakika sonra tekrar dene.';
      throw new BrowserFault('INTERNAL_ERROR', message);
    }
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      if (response.status === 401) throw new BrowserFault('INTERNAL_ERROR', 'Asistanın Cloudflare erişim ayarı geçersiz.');
      if (response.status === 403) throw new BrowserFault('POLICY_BLOCKED', 'Bu hesap maskotun ekip erişim listesinde bulunmuyor.');
      if (error?.error === 'mascot_not_configured') throw new BrowserFault('INTERNAL_ERROR', 'Ekip sunucusunda maskot henüz etkinleştirilmedi.');
      throw new BrowserFault('INTERNAL_ERROR', 'Bulut asistanı şu anda yanıt veremiyor.');
    }
    if (response.headers.get('Content-Type')?.split(';')[0] !== MASCOT_STREAM_TYPE) return parseReply(await response.json());
    if (response.body) for await (const line of mascotLines(response.body, signal)) {
      const part = JSON.parse(line);
      if (part?.type === 'reply') return parseReply(part);
      if (part?.type === 'error') break;
      if (part?.type === 'preview' && typeof part.text === 'string' && part.text.length <= MASCOT_REPLY_LIMIT) showPreview(part.text);
    }
    signal.throwIfAborted();
    throw new BrowserFault('INTERNAL_ERROR', 'Asistandan geçerli bir yanıt gelmedi.');
  } catch (error) {
    if (error instanceof BrowserFault) throw error;
    if (cancellation.aborted) throw new BrowserFault('OPERATION_CANCELLED', 'Asistan isteği iptal edildi.');
    if (timeout.aborted) throw new BrowserFault('INTERNAL_ERROR', 'Asistan zamanında yanıt vermedi. Tekrar dene.');
    throw new BrowserFault('INTERNAL_ERROR', 'Maskot asistanına ulaşılamadı.');
  }
}
