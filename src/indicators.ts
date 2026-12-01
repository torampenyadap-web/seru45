import type { Candle } from './types';

const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

export function sma(values: number[], n: number): number | null {
  return values.length < n ? null : avg(values.slice(-n));
}

export function ema(values: number[], n: number): number[] {
  const k = 2 / (n + 1);
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : v * k + out[i - 1] * (1 - k)));
  return out;
}

export function rsi(values: number[], n = 14): number | null {
  if (values.length <= n) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  for (let i = n + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

export function macdHistogram(values: number[]): number | null {
  if (values.length < 35) return null;
  const e12 = ema(values, 12);
  const e26 = ema(values, 26);
  const macd = e12.map((x, i) => x - e26[i]);
  const signal = ema(macd, 9);
  return macd[macd.length - 1] - signal[signal.length - 1];
}

export function pctChange(values: number[], back: number): number | null {
  if (values.length <= back) return null;
  const prev = values[values.length - 1 - back];
  return prev === 0 ? null : (values[values.length - 1] / prev - 1) * 100;
}

export function supportResistance(candles: Candle[], n = 20): { support: number; resistance: number } {
  const recent = candles.slice(-n);
  return {
    support: Math.min(...recent.map((c) => c.l)),
    resistance: Math.max(...recent.map((c) => c.h)),
  };
}

export function volumeRatio(candles: Candle[], n = 20): number | null {
  if (candles.length < n + 1) return null;
  const base = avg(candles.slice(-n - 1, -1).map((c) => c.v));
  return base === 0 ? null : candles[candles.length - 1].v / base;
}
