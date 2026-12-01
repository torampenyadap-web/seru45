import { describe, expect, it } from 'vitest';
import { parseBatch, parseMarket } from '../src/analysis';
import { buildConsensus } from '../src/consensus';
import { esc } from '../src/email';
import { extractJson } from '../src/json';
import { parseTitles } from '../src/sources/news';
import type { Signal, StockCall } from '../src/types';

const call = (sinyal: Signal, keyakinan = 60): StockCall => ({
  symbol: 'BBCA', sinyal, keyakinan, support: 1, resistance: 2, alasan: 'a', risiko: 'r',
});

describe('extractJson', () => {
  it('membuang blok think dan pagar kode', () => {
    const text = '<think>mikir {x}</think>```json\n{"a":1}\n```';
    expect(extractJson(text)).toEqual({ a: 1 });
  });

  it('melempar error bila tidak ada JSON', () => {
    expect(() => extractJson('tidak ada')).toThrow();
  });
});

describe('parseBatch', () => {
  const text = (items: object[]) => JSON.stringify({ emiten: items });

  it('menerima jawaban lengkap dan menormalkan sinyal', () => {
    const out = parseBatch(text([{ symbol: 'bbca', sinyal: 'BELI', keyakinan: 150, alasan: 'ok' }]), ['BBCA']);
    expect(out[0]).toMatchObject({ symbol: 'BBCA', sinyal: 'beli', keyakinan: 100 });
  });

  it('menolak jawaban bila ada emiten hilang', () => {
    expect(() => parseBatch(text([{ symbol: 'BBCA', sinyal: 'beli' }]), ['BBCA', 'BBRI'])).toThrow(/BBRI/);
  });
});

describe('parseMarket', () => {
  it('menolak ringkasan kosong', () => {
    expect(() => parseMarket('{"ringkasan":""}')).toThrow();
  });
});

describe('buildConsensus', () => {
  it('mayoritas 2 suara menang', () => {
    const c = buildConsensus('BBCA', [call('beli', 80), call('beli', 60), call('jual')]);
    expect(c.hasil).toBe('beli');
    expect(c.keyakinan).toBe(70);
  });

  it('seri ditandai tidak sepakat', () => {
    expect(buildConsensus('BBCA', [call('beli'), call('jual')]).hasil).toBe('tidak sepakat');
    expect(buildConsensus('BBCA', [call('beli'), call('tahan'), call('jual')]).hasil).toBe('tidak sepakat');
  });

  it('satu jawaban dipakai apa adanya, nol jawaban tidak sepakat', () => {
    expect(buildConsensus('BBCA', [call('jual')]).hasil).toBe('jual');
    expect(buildConsensus('BBCA', []).hasil).toBe('tidak sepakat');
  });
});

describe('esc', () => {
  it('meng-escape karakter HTML', () => {
    expect(esc('<script>"x"&')).toBe('&#60;script&#62;&#34;x&#34;&#38;');
  });
});

describe('parseTitles', () => {
  it('mengambil judul item dan membatasi jumlah', () => {
    const xml = '<channel><title>X</title><item><title>A &amp; B</title></item><item><title><![CDATA[C]]></title></item></channel>';
    expect(parseTitles(xml, 1)).toEqual(['A & B']);
    expect(parseTitles(xml, 5)).toEqual(['A & B', 'C']);
  });
});
