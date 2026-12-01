import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { chunk } from './http';
import type { Candle, Consensus } from './types';

export function getDb(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

async function upsert(db: SupabaseClient, table: string, rows: object[], onConflict: string) {
  for (const part of chunk(rows, 500)) {
    const { error } = await db.from(table).upsert(part, { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

export function saveCandles(db: SupabaseClient, table: 'riwayat_saham_harian' | 'riwayat_saham_perjam', symbol: string, candles: Candle[]) {
  const rows = candles.map((c) => ({
    symbol,
    timestamp: new Date(c.t).toISOString(),
    open: c.o,
    high: c.h,
    low: c.l,
    close: c.c,
    volume: c.v,
  }));
  return upsert(db, table, rows, 'symbol,timestamp');
}

export function saveConsensus(db: SupabaseClient, tanggal: string, consensus: Consensus[], detail: Record<string, unknown>) {
  const rows = consensus.map((c) => ({
    tanggal,
    symbol: c.symbol,
    hasil: c.hasil,
    votes: c.votes,
    keyakinan: c.keyakinan,
    jumlah_model: c.jumlahModel,
    detail: detail[c.symbol] ?? null,
  }));
  return upsert(db, 'analisis_harian', rows, 'tanggal,symbol');
}
