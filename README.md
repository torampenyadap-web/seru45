# seru45

Analisis harian saham **LQ45** oleh **3 model AI gratis** (OpenRouter), dikirim ke email setiap hari. Seluruh proses berjalan di **GitHub Actions** (batas 60 menit per job), tanpa server dan tanpa Vercel.

> Analisis dihasilkan model AI gratis untuk tujuan edukasi dan **bukan saran investasi**.

## Poin yang dianalisis

1. **Konsensus sinyal** beli/tahan/jual per emiten dari 3 model berbeda. Suara dihitung dengan kode: mayoritas minimal 2 suara menang, selain itu ditandai "tidak sepakat".
2. **Teknikal harian dan per jam**: perubahan harga 1 hari / 5 hari / 1 bulan / ~7 jam terakhir, SMA 20 dan 50, RSI 14, histogram MACD.
3. **Support dan resistance** (20 hari terakhir) beserta level risiko dari tiap model.
4. **Volume**: rasio volume terhadap rata-rata 20 hari, lonjakan ≥ 2x.
5. **Dividen**: dividen terakhir dan yield 12 bulan dari riwayat Yahoo Finance (bukan jadwal ex-date mendatang).
6. **Berita** terbaru per emiten (judul dari Google News RSS) sebagai konteks untuk model.
7. **Gambaran pasar**: IHSG, saham naik/turun terbesar, sebaran sinyal, ringkasan dari 3 model.
8. **Catatan kualitas data**: emiten yang gagal diambil, kelompok yang kurang dari 3 jawaban, durasi proses.

## Cara kerja

- Jadwal: tiap hari `23:00 UTC` (06:00 WIB), plus tombol **Run workflow** manual (`.github/workflows/daily-analysis.yml`).
- 45 emiten dibagi 3 kelompok (15 emiten). Tiap kelompok menembak model gratis OpenRouter per gelombang dan mengambil **3 jawaban valid dari model berbeda**. Jawaban tidak valid (bukan JSON sesuai skema, emiten hilang) dibuang.
- Anggaran waktu total 55 menit. Bila habis, email tetap dikirim dengan jawaban yang sudah masuk.
- Riwayat harga dan hasil konsensus disimpan ke Supabase (opsional: dilewati bila `SUPABASE_SERVICE_KEY` kosong).

## Setup

1. Fork atau clone repo ini.
2. Supabase: jalankan `sql/schema.sql` di SQL Editor.
3. Di **Settings → Secrets and variables → Actions**, isi secrets:

| Secret | Keterangan |
|---|---|
| `SUPABASE_URL` | URL proyek Supabase |
| `SUPABASE_SERVICE_KEY` | kunci service role (rahasia) |
| `OPENROUTER_API_KEY` | API key OpenRouter |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | contoh Gmail: `smtp.gmail.com` / `587` / `false` |
| `SMTP_USER` / `SMTP_PASS` | akun email dan App Password |
| `SMTP_FROM` | pengirim, contoh `Analisis LQ45 <akun@gmail.com>` |
| `SMTP_TARGET_EMAIL` | penerima laporan |

Opsional (tidak wajib): `OPENROUTER_MODELS` (daftar model prioritas, dipisah koma), `OPENROUTER_CONCURRENCY`, `OPENROUTER_WAVE_TIMEOUT_MS`, `OPENROUTER_MAX_TOKENS`, `TOTAL_BUDGET_MS`.

## Lokal

```bash
cp .env.example .env   # isi nilainya
npm install
npm test
npm run dry-run        # tulis out/preview.html, email tidak dikirim
npm start              # kirim email sungguhan
```

Butuh Node.js 22.9 atau lebih baru.

## Daftar emiten

Konstituen LQ45 ada di `src/lq45.ts`. IDX merevisi daftarnya tiap Februari dan Agustus, jadi perbarui file itu saat ada pengumuman baru.

## Keamanan

- Repo publik: log Actions hanya mencetak status dan jumlah, tidak pernah isi laporan atau rahasia.
- Semua teks dari AI dan sumber luar di-escape sebelum masuk HTML email.
- Rahasia hanya lewat GitHub Secrets dan `.env` lokal (sudah di `.gitignore`).
- Tabel Supabase memakai RLS tanpa policy: hanya service role (server) yang bisa mengakses.

## Keterbatasan

- Tier gratis OpenRouter dibatasi 50 permintaan model gratis per hari (1000 bila saldo akun minimal 10 kredit; kredit tidak terpakai oleh model gratis). Kode membatasi `OPENROUTER_MAX_REQUESTS` (default 45) per run, dan model gratis sering kena rate limit, jadi jumlah jawaban tidak selalu 3.
- Yahoo Finance dapat memblokir IP datacenter sewaktu-waktu.
- Jadwal dividen mendatang (ex-date) belum diambil, hanya riwayat.
