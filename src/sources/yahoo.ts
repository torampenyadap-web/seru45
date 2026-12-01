import { fetchRetry } from '../http';
import type { Candle, Chart, Dividend } from '../types';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'application/json',
};

export const IHSG = '^JKSE';

export const toTicker = (symbol: string) => (symbol.startsWith('^') ? symbol : `${symbol}.JK`);

interface RawQuote {
  open?: (number | null)[];
  high?: (number | null)[];
  low?: (number | null)[];
  close?: (number | null)[];
  volume?: (number | null)[];
}

function parseCandles(timestamps: number[], q: RawQuote): Candle[] {
  const out: Candle[] = [];
  timestamps.forEach((ts, i) => {
    const [o, h, l, c] = [q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i]];
    if (o == null || h == null || l == null || c == null) return;
    out.push({ t: ts * 1000, o, h, l, c, v: q.volume?.[i] ?? 0 });
  });
  return out;
}

function parseDividends(raw: Record<string, { amount: number; date: number }> | undefined): Dividend[] {
  return Object.values(raw ?? {})
    .map((d) => ({ t: d.date * 1000, amount: d.amount }))
    .sort((a, b) => a.t - b.t);
}

export async function fetchChart(symbol: string, range: string, interval: string, withDividends = false): Promise<Chart> {
  const events = withDividends ? '&events=div' : '';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(toTicker(symbol))}?range=${range}&interval=${interval}${events}`;
  const json = await (await fetchRetry(url, { headers: HEADERS })).json();
  const result = json?.chart?.result?.[0];
  if (!result?.timestamp) throw new Error(`Data Yahoo kosong untuk ${symbol}`);
  return {
    candles: parseCandles(result.timestamp, result.indicators?.quote?.[0] ?? {}),
    dividends: parseDividends(result.events?.dividends),
  };
}
