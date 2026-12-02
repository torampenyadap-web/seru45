export interface Candle {
  t: number; // epoch ms
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface Dividend {
  t: number; // epoch ms
  amount: number;
}

export interface Chart {
  candles: Candle[];
  dividends: Dividend[];
}

export type Signal = 'beli' | 'tahan' | 'jual';

export interface Snapshot {
  symbol: string;
  close: number;
  chg1d: number | null;
  chg5d: number | null;
  chg1m: number | null;
  chgJam: number | null;
  sma20: number | null;
  sma50: number | null;
  rsi14: number | null;
  macdHist: number | null;
  volRatio: number | null;
  support: number;
  resistance: number;
  dividenTerakhir: { amount: number; tanggal: string } | null;
  yield12bln: number | null;
  harian: number[]; // penutupan harian ~1 bulan terakhir (lama -> baru)
  perJam: number[]; // penutupan per jam 5 hari terakhir (lama -> baru)
  berita: string[];
}

export interface StockCall {
  symbol: string;
  sinyal: Signal;
  keyakinan: number;
  support: number | null;
  resistance: number | null;
  alasan: string;
  risiko: string;
}

export interface MarketView {
  ringkasan: string;
  perhatian: string[];
}

export interface Answer<T> {
  model: string;
  value: T;
}

export interface Consensus {
  symbol: string;
  votes: Record<Signal, number>;
  hasil: Signal | 'tidak sepakat';
  keyakinan: number | null;
  jumlahModel: number;
}
