import { parseMascotWebSources } from '../../src/shared/mascot';
import { cleanSearchText as clean, type SearchHit } from '../../src/shared/mascot-web-search';



export async function searchWikipedia(question: string): Promise<SearchHit[]> {
  const text = question.replace(/\s+/g, ' ').trim().slice(0, 200);
  const query = text.replace(/^(?:what (?:is|are)|who (?:is|was|were))\s+/i, '')
    .replace(/\s+(?:nedir|kimdir|ne demek|ne anlama gelir)[?.!]*$/iu, '').replace(/[?.!]+$/, '').trim() || text;
  if (!query) return [];
  const search = async (host: string) => {
    const url = new URL('/w/rest.php/v1/search/page', `https://${host}`);
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '3');
    const response = await fetch(url, {
      headers: { 'User-Agent': 'BrowserCoreMascot/1.0 (https://github.com/irmak-b/Browser-v0.1)' },
      redirect: 'manual', signal: AbortSignal.timeout(1800),
    });
    if (!response.ok) return [];
    const data = await response.json() as { pages?: unknown[] };
    if (!Array.isArray(data?.pages)) return [];
    return data.pages.slice(0, 3).flatMap(value => {
      const page = value as { key?: unknown; title?: unknown; excerpt?: unknown; description?: unknown } | null;
      if (typeof page?.key !== 'string' || !page.key || page.key.length > 160) return [];
      const title = clean(page.title, 160);
      const summary = [clean(page.description, 130), clean(page.excerpt, 260)].filter(Boolean).join(' — ');
      const [source] = parseMascotWebSources([{ title, url: `https://${host}/wiki/${encodeURIComponent(page.key)}` }]);
      return source && summary ? [{ ...source, title: `${title.slice(0, 148)} · Wikipedia`, summary }] : [];
    });
  };
  const first = await search('tr.wikipedia.org').catch(() => []);
  return first.length ? first : search('en.wikipedia.org').catch(() => []);
}
