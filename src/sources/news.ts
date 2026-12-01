import { fetchRetry } from '../http';

const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' };

const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&(amp|quot|#39|lt|gt);/g, (m) => ENTITIES[m] ?? m)
    .trim();

export function parseTitles(xml: string, limit: number): string[] {
  const titles: string[] = [];
  for (const m of xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)) {
    titles.push(decode(m[1]));
    if (titles.length >= limit) break;
  }
  return titles;
}

export async function fetchNews(symbol: string, limit = 3): Promise<string[]> {
  const q = encodeURIComponent(`${symbol} saham`);
  const url = `https://news.google.com/rss/search?q=${q}&hl=id&gl=ID&ceid=ID:id`;
  const res = await fetchRetry(url, {}, 1);
  return parseTitles(await res.text(), limit);
}
