import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { chunk } from './http';
import type { RunLog } from './runlog';
import type { Candle, Consensus } from './types';

export type RunStatus = 'sukses' | 'sebagian' | 'gagal';

export function getDb(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

async function write(db: SupabaseClient, table: string, rows: object[], onConflict?: string) {
  for (const part of chunk(rows, 500)) {
    const query = db.from(table);
    const { error } = onConflict ? await query.upsert(part, { onConflict }) : await query.insert(part);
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
  return write(db, table, rows, 'symbol,timestamp');
}

export function saveConsensus(db: SupabaseClient, runId: string, tanggal: string, consensus: Consensus[], detail: Record<string, unknown>) {
  const rows = consensus.map((c) => ({
    run_id: runId,
    tanggal,
    symbol: c.symbol,
    hasil: c.hasil,
    votes: c.votes,
    keyakinan: c.keyakinan,
    jumlah_model: c.jumlahModel,
    detail: detail[c.symbol] ?? null,
  }));
  return write(db, 'analisis_harian', rows, 'tanggal,symbol');
}

export function startRun(db: SupabaseClient, run: RunLog, pemicu: string) {
  return write(db, 'log_run', [{ id: run.id, mulai_at: run.mulai.toISOString(), pemicu, status: 'berjalan' }]);
}

export async function finishRun(
  db: SupabaseClient,
  run: RunLog,
  result: { status: RunStatus; jumlahEmiten: number; jumlahGagalData: number; ringkasan: unknown; error?: string },
) {
  const { error } = await db
    .from('log_run')
    .update({
      status: result.status,
      selesai_at: new Date().toISOString(),
      durasi_detik: Math.round((Date.now() - run.mulai.getTime()) / 1000),
      jumlah_emiten: result.jumlahEmiten,
      jumlah_gagal_data: result.jumlahGagalData,
      ringkasan: result.ringkasan,
      error: result.error ?? null,
    })
    .eq('id', run.id);
  if (error) throw new Error(`log_run: ${error.message}`);
}

export function saveEvents(db: SupabaseClient, run: RunLog) {
  const rows = run.events.map((e) => ({
    run_id: run.id,
    waktu: e.waktu,
    level: e.level,
    tahap: e.tahap,
    pesan: e.pesan,
    detail: e.detail ?? null,
  }));
  return write(db, 'log_peristiwa', rows);
}

export interface EmailLog {
  status: 'terkirim' | 'gagal' | 'dry-run';
  penerima: string;
  subjek: string;
  html: string;
  error?: string;
}

export function saveEmailLog(db: SupabaseClient, runId: string, log: EmailLog) {
  return write(db, 'log_email', [{
    run_id: runId,
    status: log.status,
    penerima: log.penerima,
    subjek: log.subjek,
    ukuran_byte: Buffer.byteLength(log.html),
    isi_html: log.html,
    error: log.error ?? null,
  }]);
}

export interface AiLog {
  jenis: 'emiten' | 'pasar';
  kelompok: number | null;
  model: string;
  simbol: string[] | null;
  isi: unknown;
}

export function saveAiAnswers(db: SupabaseClient, runId: string, answers: AiLog[]) {
  return write(db, 'hasil_ai', answers.map((a) => ({ run_id: runId, ...a })));
}
