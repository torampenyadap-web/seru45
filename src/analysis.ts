import { askModels } from './ai';
import { extractJson, limitText, toNumberOrNull } from './json';
import type { Answer, Consensus, MarketView, Signal, Snapshot, StockCall } from './types';

const SIGNALS: readonly Signal[] = ['beli', 'tahan', 'jual'];

const RULES = `Aturan: jawab HANYA dengan satu objek JSON valid (tanpa teks lain, tanpa markdown). ` +
  `Gunakan Bahasa Indonesia. Hanya gunakan data yang diberikan, jangan mengarang angka atau berita. ` +
  `Ini analisis edukasi, bukan saran investasi.`;

export function buildBatchPrompt(snaps: Snapshot[]): string {
  return `Kamu analis saham Indonesia. Analisis emiten LQ45 berikut berdasarkan data teknikal, dividen, dan judul berita.
Kolom: chg1d/5d/1m = perubahan harga (%), chgJam = perubahan ~7 jam perdagangan terakhir (%), rsi14, macdHist, volRatio = volume hari ini / rata-rata 20 hari, yield12bln = yield dividen 12 bulan (%).
Seri harga (urut dari lama ke baru, gunakan untuk menilai tren): harian = penutupan harian ~1 bulan terakhir, perJam = penutupan per jam 5 hari terakhir.

DATA:
${JSON.stringify(snaps)}

${RULES}
Format: {"emiten":[{"symbol":"KODE","sinyal":"beli|tahan|jual","keyakinan":0-100,"support":angka,"resistance":angka,"alasan":"maks 2 kalimat","risiko":"maks 1 kalimat"}]}
Wajib ada satu entri untuk setiap symbol: ${snaps.map((s) => s.symbol).join(', ')}.`;
}

export function parseBatch(text: string, symbols: string[]): StockCall[] {
  const list = (extractJson(text) as { emiten?: unknown }).emiten;
  if (!Array.isArray(list)) throw new Error('Field emiten tidak ada');
  const calls = new Map<string, StockCall>();
  for (const item of list as Record<string, unknown>[]) {
    const symbol = String(item.symbol ?? '').toUpperCase();
    const sinyal = String(item.sinyal ?? '').toLowerCase() as Signal;
    if (!symbols.includes(symbol) || !SIGNALS.includes(sinyal)) continue;
    calls.set(symbol, {
      symbol,
      sinyal,
      keyakinan: Math.min(100, Math.max(0, toNumberOrNull(item.keyakinan) ?? 50)),
      support: toNumberOrNull(item.support),
      resistance: toNumberOrNull(item.resistance),
      alasan: limitText(item.alasan),
      risiko: limitText(item.risiko, 250),
    });
  }
  const missing = symbols.filter((s) => !calls.has(s));
  if (missing.length) throw new Error(`Emiten hilang: ${missing.join(',')}`);
  return symbols.map((s) => calls.get(s) as StockCall);
}

export function analyseBatch(snaps: Snapshot[], deadline: number): Promise<Answer<StockCall[]>[]> {
  const symbols = snaps.map((s) => s.symbol);
  return askModels(buildBatchPrompt(snaps), (text) => parseBatch(text, symbols), deadline);
}

export function buildMarketPrompt(ihsg: Snapshot | null, snaps: Snapshot[], consensus: Consensus[]): string {
  const movers = [...snaps].filter((s) => s.chg1d !== null).sort((a, b) => (b.chg1d ?? 0) - (a.chg1d ?? 0));
  const brief = (s: Snapshot) => ({ symbol: s.symbol, chg1d: s.chg1d, volRatio: s.volRatio, rsi14: s.rsi14 });
  const votes = consensus.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.hasil]: (acc[c.hasil] ?? 0) + 1 }), {});
  return `Kamu analis pasar saham Indonesia. Buat gambaran pasar hari ini untuk LQ45.

IHSG: ${JSON.stringify(ihsg)}
Top naik: ${JSON.stringify(movers.slice(0, 5).map(brief))}
Top turun: ${JSON.stringify(movers.slice(-5).reverse().map(brief))}
Lonjakan volume: ${JSON.stringify(snaps.filter((s) => (s.volRatio ?? 0) >= 2).map(brief))}
Sebaran sinyal konsensus model: ${JSON.stringify(votes)}

${RULES}
Format: {"ringkasan":"maks 120 kata","perhatian":["maks 5 butir singkat"]}`;
}

export function parseMarket(text: string): MarketView {
  const obj = extractJson(text) as { ringkasan?: unknown; perhatian?: unknown };
  const ringkasan = limitText(obj.ringkasan, 900);
  if (!ringkasan) throw new Error('Ringkasan kosong');
  const perhatian = Array.isArray(obj.perhatian) ? obj.perhatian.map((p) => limitText(p, 200)).filter(Boolean).slice(0, 5) : [];
  return { ringkasan, perhatian };
}

export function analyseMarket(ihsg: Snapshot | null, snaps: Snapshot[], consensus: Consensus[], deadline: number) {
  return askModels(buildMarketPrompt(ihsg, snaps, consensus), parseMarket, deadline);
}
