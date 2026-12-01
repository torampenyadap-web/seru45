import { describe, expect, it } from 'vitest';
import { macdHistogram, pctChange, rsi, sma, supportResistance, volumeRatio } from '../src/indicators';
import type { Candle } from '../src/types';

const candle = (c: number, v = 100): Candle => ({ t: 0, o: c, h: c + 1, l: c - 1, c, v });
const rising = Array.from({ length: 40 }, (_, i) => i + 1);

describe('indicators', () => {
  it('sma menghitung rata-rata n terakhir dan null bila data kurang', () => {
    expect(sma([1, 2, 3, 4], 2)).toBe(3.5);
    expect(sma([1], 2)).toBeNull();
  });

  it('rsi = 100 untuk tren naik murni dan null bila data kurang', () => {
    expect(rsi(rising)).toBe(100);
    expect(rsi([1, 2, 3])).toBeNull();
  });

  it('macdHistogram null bila data < 35 dan terhitung bila cukup', () => {
    expect(macdHistogram(rising.slice(0, 20))).toBeNull();
    expect(macdHistogram(rising)).not.toBeNull();
  });

  it('pctChange menghitung persen perubahan', () => {
    expect(pctChange([100, 110], 1)).toBeCloseTo(10);
    expect(pctChange([100], 1)).toBeNull();
  });

  it('supportResistance memakai low/high n candle terakhir', () => {
    const { support, resistance } = supportResistance([candle(10), candle(20)], 2);
    expect(support).toBe(9);
    expect(resistance).toBe(21);
  });

  it('volumeRatio membandingkan volume terakhir dengan rata-rata sebelumnya', () => {
    const data = [...Array.from({ length: 20 }, () => candle(10, 100)), candle(10, 300)];
    expect(volumeRatio(data)).toBe(3);
  });
});
