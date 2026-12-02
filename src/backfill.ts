import { getDb, saveCandles } from './db';
import { mapPool } from './http';
import { LQ45 } from './lq45';
import { errorMessage } from './runlog';
import { fetchChart } from './sources/yahoo';

// Isi awal riwayat harga LQ45 ke Supabase: harian 3 bulan, per jam 7 hari (sumber: Yahoo Finance).
async function main() {
  const db = getDb();
  if (!db) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_KEY belum diisi');
  let harian = 0;
  let perjam = 0;
  const gagal: string[] = [];
  await mapPool(LQ45, 5, async (symbol) => {
    try {
      const [daily, hourly] = await Promise.all([fetchChart(symbol, '3mo', '1d'), fetchChart(symbol, '7d', '60m')]);
      await saveCandles(db, 'riwayat_saham_harian', symbol, daily.candles);
      await saveCandles(db, 'riwayat_saham_perjam', symbol, hourly.candles);
      harian += daily.candles.length;
      perjam += hourly.candles.length;
    } catch (e) {
      gagal.push(`${symbol} (${errorMessage(e)})`);
    }
  });
  console.log(`[backfill] harian: ${harian} baris, per jam: ${perjam} baris, ${LQ45.length - gagal.length}/${LQ45.length} emiten`);
  if (gagal.length) console.log(`[backfill] gagal: ${gagal.join(', ')}`);
}

main().catch((e) => {
  console.error(`[fatal] ${errorMessage(e)}`);
  process.exit(1);
});
