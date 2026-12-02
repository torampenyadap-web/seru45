import { macdHistogram, pctChange, round, rsi, sma, supportResistance, volumeRatio } from './indicators';
import { fetchNews } from './sources/news';
import { fetchChart } from './sources/yahoo';
import type { Candle, Dividend, Snapshot } from './types';

const DAY_MS = 24 * 3600 * 1000;
const YEAR_MS = 365 * DAY_MS;
const DAILY_POINTS = 22; // ~1 bulan perdagangan
const HOURLY_DAYS = 5;

const rounded = (n: number | null) => (n === null ? null : round(n));

function dividendInfo(dividends: Dividend[], close: number, now: number) {
  const last = dividends[dividends.length - 1];
  const sum12 = dividends.filter((d) => now - d.t <= YEAR_MS).reduce((a, d) => a + d.amount, 0);
  return {
    dividenTerakhir: last ? { amount: round(last.amount), tanggal: new Date(last.t).toISOString().slice(0, 10) } : null,
    yield12bln: sum12 > 0 && close > 0 ? round((sum12 / close) * 100) : null,
  };
}

export function buildSnapshot(
  symbol: string,
  daily: Candle[],
  hourly: Candle[],
  dividends: Dividend[],
  berita: string[],
  now = Date.now(),
): Snapshot {
  const closes = daily.map((c) => c.c);
  const close = closes[closes.length - 1];
  const { support, resistance } = supportResistance(daily);
  const lastHour = hourly.length ? hourly[hourly.length - 1].t : 0;
  return {
    symbol,
    close,
    chg1d: rounded(pctChange(closes, 1)),
    chg5d: rounded(pctChange(closes, 5)),
    chg1m: rounded(pctChange(closes, 21)),
    chgJam: rounded(pctChange(hourly.map((c) => c.c), 7)),
    sma20: rounded(sma(closes, 20)),
    sma50: rounded(sma(closes, 50)),
    rsi14: rounded(rsi(closes)),
    macdHist: rounded(macdHistogram(closes)),
    volRatio: rounded(volumeRatio(daily)),
    support: round(support),
    resistance: round(resistance),
    ...dividendInfo(dividends, close, now),
    harian: daily.slice(-DAILY_POINTS).map((c) => round(c.c)),
    perJam: hourly.filter((c) => c.t > lastHour - HOURLY_DAYS * DAY_MS).map((c) => round(c.c)),
    berita,
  };
}

export interface Loaded {
  snapshot: Snapshot;
  daily: Candle[];
  hourly: Candle[];
}

export async function loadSymbol(symbol: string): Promise<Loaded> {
  const [dailyChart, hourlyChart, berita] = await Promise.all([
    fetchChart(symbol, '1y', '1d', true),
    fetchChart(symbol, '7d', '60m'),
    fetchNews(symbol).catch(() => [] as string[]),
  ]);
  if (dailyChart.candles.length < 2) throw new Error(`Riwayat harian ${symbol} terlalu pendek`);
  return {
    snapshot: buildSnapshot(symbol, dailyChart.candles, hourlyChart.candles, dailyChart.dividends, berita),
    daily: dailyChart.candles,
    hourly: hourlyChart.candles,
  };
}
