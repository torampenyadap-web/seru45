import { mkdir, writeFile } from 'node:fs/promises';
import { analyseBatch, analyseMarket } from './analysis';
import { consensusFromAnswers } from './consensus';
import { getDb, saveCandles, saveConsensus } from './db';
import { renderReport, sendEmail, type BatchResult } from './email';
import { chunk, mapPool } from './http';
import { BATCH_SIZE, LQ45 } from './lq45';
import { loadSymbol, type Loaded } from './snapshot';
import { IHSG } from './sources/yahoo';
import type { StockCall } from './types';

const BUDGET_MS = Number(process.env.TOTAL_BUDGET_MS || 55 * 60_000);

const todayWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

const longDateWib = () =>
  new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date());

async function loadAll() {
  const loaded: Loaded[] = [];
  const failed: string[] = [];
  await mapPool(LQ45, 5, async (symbol) => {
    try {
      loaded.push(await loadSymbol(symbol));
    } catch {
      failed.push(symbol);
    }
  });
  const order = new Map(LQ45.map((s, i) => [s, i]));
  loaded.sort((a, b) => (order.get(a.snapshot.symbol) ?? 0) - (order.get(b.snapshot.symbol) ?? 0));
  return { loaded, failed };
}

async function persist(loaded: Loaded[]) {
  const db = getDb();
  if (!db) {
    console.log('[db] SUPABASE_SERVICE_KEY kosong, penyimpanan dilewati');
    return null;
  }
  try {
    await mapPool(loaded, 5, async ({ snapshot, daily, hourly }) => {
      await saveCandles(db, 'riwayat_saham_harian', snapshot.symbol, daily.slice(-60));
      await saveCandles(db, 'riwayat_saham_perjam', snapshot.symbol, hourly);
    });
    console.log('[db] riwayat harga tersimpan');
  } catch (e) {
    console.log(`[db] gagal menyimpan riwayat: ${e instanceof Error ? e.message : 'error'}`);
  }
  return db;
}

async function main() {
  const start = Date.now();
  const deadline = start + BUDGET_MS;
  const dryRun = process.argv.includes('--dry-run');

  const { loaded, failed } = await loadAll();
  console.log(`[data] ${loaded.length} emiten dimuat, ${failed.length} gagal`);
  if (loaded.length === 0) throw new Error('Tidak ada data emiten yang berhasil dimuat');

  const db = await persist(loaded);
  const snapshots = loaded.map((l) => l.snapshot);

  // Batch dijalankan 2 sekaligus agar tidak menghabiskan kuota model gratis.
  const batches: BatchResult[] = await mapPool(chunk(snapshots, BATCH_SIZE), 2, async (group) => ({
    symbols: group.map((s) => s.symbol),
    answers: await analyseBatch(group, deadline),
  }));
  batches.forEach((b, i) => console.log(`[ai] kelompok ${i + 1}: ${b.answers.length} jawaban`));

  const consensus = batches.flatMap((b) => consensusFromAnswers(b.symbols, b.answers));
  const ihsg = await loadSymbol(IHSG).then((l) => l.snapshot).catch(() => null);
  const market = await analyseMarket(ihsg, snapshots, consensus, deadline);

  const tanggal = longDateWib();
  const report = renderReport({
    tanggal,
    ihsg,
    snapshots,
    consensus,
    batches,
    market,
    gagalData: failed,
    durasiMenit: Math.round((Date.now() - start) / 60000),
  });

  if (db) {
    const detail: Record<string, { model: string; call: StockCall }[]> = {};
    for (const b of batches) for (const a of b.answers) for (const call of a.value) (detail[call.symbol] ??= []).push({ model: a.model, call });
    await saveConsensus(db, todayWib(), consensus, detail).catch((e) => console.log(`[db] gagal menyimpan analisis: ${e.message}`));
  }

  if (dryRun) {
    await mkdir('out', { recursive: true });
    await writeFile('out/preview.html', report.html);
    console.log('[email] dry-run: out/preview.html ditulis, email tidak dikirim');
    return;
  }
  await sendEmail(report);
  console.log('[email] terkirim');
}

main().catch((e) => {
  console.error(`[fatal] ${e instanceof Error ? e.message : 'error'}`);
  process.exit(1);
});
