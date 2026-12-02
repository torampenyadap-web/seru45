import type { SupabaseClient } from '@supabase/supabase-js';
import { mkdir, writeFile } from 'node:fs/promises';
import { aiStats } from './ai';
import { analyseBatch, analyseMarket } from './analysis';
import { consensusFromAnswers } from './consensus';
import { finishRun, getDb, saveAiAnswers, saveCandles, saveConsensus, saveEmailLog, saveEvents, startRun, type AiLog, type RunStatus } from './db';
import { emailTarget, renderReport, sendEmail, type BatchResult } from './email';
import { chunk, mapPool } from './http';
import { BATCH_SIZE, LQ45 } from './lq45';
import { errorMessage, RunLog } from './runlog';
import { loadSymbol, type Loaded } from './snapshot';
import { IHSG } from './sources/yahoo';
import type { StockCall } from './types';

const BUDGET_MS = Number(process.env.TOTAL_BUDGET_MS || 55 * 60_000);

const todayWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

const longDateWib = () =>
  new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date());

function trigger(dryRun: boolean) {
  if (dryRun) return 'dry-run';
  const event = process.env.GITHUB_EVENT_NAME;
  if (!event) return 'lokal';
  return event === 'schedule' ? 'jadwal' : 'manual';
}

async function loadAll(run: RunLog) {
  const loaded: Loaded[] = [];
  const failed: string[] = [];
  await mapPool(LQ45, 5, async (symbol) => {
    try {
      loaded.push(await loadSymbol(symbol));
    } catch (e) {
      failed.push(symbol);
      run.add('warn', 'data', `gagal memuat ${symbol}`, { symbol, error: errorMessage(e) });
    }
  });
  const order = new Map(LQ45.map((s, i) => [s, i]));
  loaded.sort((a, b) => (order.get(a.snapshot.symbol) ?? 0) - (order.get(b.snapshot.symbol) ?? 0));
  run.add('info', 'data', `${loaded.length} emiten dimuat, ${failed.length} gagal`, { gagal: failed });
  return { loaded, failed };
}

type WithDb = (tahap: string, label: string, fn: (db: SupabaseClient) => Promise<unknown>) => Promise<unknown>;

async function deliver(run: RunLog, withDb: WithDb, report: ReturnType<typeof renderReport>, dryRun: boolean) {
  const penerima = emailTarget();
  const log = { penerima, subjek: report.subject, html: report.html };
  if (dryRun) {
    await mkdir('out', { recursive: true });
    await writeFile('out/preview.html', report.html);
    run.add('info', 'email', 'dry-run: out/preview.html ditulis, email tidak dikirim');
    await withDb('db', 'catat email', (db) => saveEmailLog(db, run.id, { ...log, status: 'dry-run' }));
    return;
  }
  try {
    await sendEmail(report);
  } catch (e) {
    run.add('error', 'email', 'gagal mengirim email', { error: errorMessage(e), penerima });
    await withDb('db', 'catat email', (db) => saveEmailLog(db, run.id, { ...log, status: 'gagal', error: errorMessage(e) }));
    throw e;
  }
  run.add('info', 'email', 'terkirim', { penerima, subjek: report.subject });
  await withDb('db', 'catat email', (db) => saveEmailLog(db, run.id, { ...log, status: 'terkirim' }));
}

async function execute(run: RunLog, withDb: WithDb, dryRun: boolean) {
  const start = Date.now();
  const deadline = start + BUDGET_MS;

  const { loaded, failed } = await loadAll(run);
  if (loaded.length === 0) throw new Error('Tidak ada data emiten yang berhasil dimuat');
  await withDb('db', 'simpan riwayat harga', (db) =>
    mapPool(loaded, 5, async ({ snapshot, daily, hourly }) => {
      await saveCandles(db, 'riwayat_saham_harian', snapshot.symbol, daily.slice(-60));
      await saveCandles(db, 'riwayat_saham_perjam', snapshot.symbol, hourly);
    }),
  );
  const snapshots = loaded.map((l) => l.snapshot);

  // Batch dijalankan 2 sekaligus agar tidak menghabiskan kuota model gratis.
  const batches: BatchResult[] = await mapPool(chunk(snapshots, BATCH_SIZE), 2, async (group) => ({
    symbols: group.map((s) => s.symbol),
    answers: await analyseBatch(group, deadline),
  }));
  batches.forEach((b, i) =>
    run.add(b.answers.length < 3 ? 'warn' : 'info', 'ai', `kelompok ${i + 1}: ${b.answers.length} jawaban`, { models: b.answers.map((a) => a.model) }),
  );

  const consensus = batches.flatMap((b) => consensusFromAnswers(b.symbols, b.answers));
  const ihsg = await loadSymbol(IHSG).then((l) => l.snapshot).catch(() => null);
  const market = await analyseMarket(ihsg, snapshots, consensus, deadline);
  run.add(market.length < 3 ? 'warn' : 'info', 'ai', `ringkasan pasar: ${market.length} jawaban`, { models: market.map((a) => a.model) });

  const aiRows: AiLog[] = [
    ...batches.flatMap((b, i) => b.answers.map((a) => ({ jenis: 'emiten' as const, kelompok: i + 1, model: a.model, simbol: b.symbols, isi: a.value }))),
    ...market.map((a) => ({ jenis: 'pasar' as const, kelompok: null, model: a.model, simbol: null, isi: a.value })),
  ];
  await withDb('db', 'simpan hasil AI', (db) => saveAiAnswers(db, run.id, aiRows));

  const detail: Record<string, { model: string; call: StockCall }[]> = {};
  for (const b of batches) for (const a of b.answers) for (const call of a.value) (detail[call.symbol] ??= []).push({ model: a.model, call });
  await withDb('db', 'simpan konsensus', (db) => saveConsensus(db, run.id, todayWib(), consensus, detail));

  const report = renderReport({
    tanggal: longDateWib(),
    ihsg,
    snapshots,
    consensus,
    batches,
    market,
    gagalData: failed,
    durasiMenit: Math.round((Date.now() - start) / 60000),
  });
  await deliver(run, withDb, report, dryRun);

  const partial = failed.length > 0 || batches.some((b) => b.answers.length < 3) || market.length === 0;
  return {
    emiten: loaded.length,
    gagalData: failed.length,
    partial,
    ringkasan: {
      github_run_id: process.env.GITHUB_RUN_ID ?? null,
      kelompok_jawaban: batches.map((b) => b.answers.length),
      jawaban_pasar: market.length,
      ai: aiStats(),
    },
  };
}

async function main() {
  const run = new RunLog();
  const dryRun = process.argv.includes('--dry-run');
  const db = getDb();
  const withDb: WithDb = (tahap, label, fn) => (db ? run.guard(tahap, label, () => fn(db)) : Promise.resolve(undefined));
  if (!db) run.add('info', 'db', 'SUPABASE_SERVICE_KEY kosong, penyimpanan dilewati');
  await withDb('db', 'catat awal run', (d) => startRun(d, run, trigger(dryRun)));

  let status: RunStatus = 'gagal';
  let error: string | undefined;
  let result: Awaited<ReturnType<typeof execute>> | undefined;
  try {
    result = await execute(run, withDb, dryRun);
    status = result.partial ? 'sebagian' : 'sukses';
  } catch (e) {
    error = errorMessage(e);
    run.add('error', 'fatal', 'run gagal', { error });
  }
  run.add('info', 'run', `selesai: ${status}`);

  await withDb('db', 'catat akhir run', (d) =>
    finishRun(d, run, {
      status,
      jumlahEmiten: result?.emiten ?? 0,
      jumlahGagalData: result?.gagalData ?? 0,
      ringkasan: result?.ringkasan ?? { ai: aiStats() },
      error,
    }),
  );
  await withDb('db', 'simpan log peristiwa', (d) => saveEvents(d, run));
  if (status === 'gagal') process.exit(1);
}

main().catch((e) => {
  console.error(`[fatal] ${errorMessage(e)}`);
  process.exit(1);
});
