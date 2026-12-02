-- Log run, peristiwa, email, dan hasil AI untuk seru45.
-- Jalankan sekali di Supabase SQL Editor SETELAH schema.sql. Aman dijalankan ulang.
-- Tabel hanya diakses server lewat service role (melewati RLS).

create table if not exists public.log_run (
  id                uuid        primary key,
  mulai_at          timestamptz not null,
  selesai_at        timestamptz,
  pemicu            text        not null default 'jadwal',
  status            text        not null default 'berjalan'
                                check (status in ('berjalan', 'sukses', 'sebagian', 'gagal')),
  durasi_detik      int,
  jumlah_emiten     int,
  jumlah_gagal_data int,
  ringkasan         jsonb,
  error             text
);

create table if not exists public.log_peristiwa (
  id      bigint      generated always as identity primary key,
  run_id  uuid        not null references public.log_run (id) on delete cascade,
  waktu   timestamptz not null,
  level   text        not null check (level in ('info', 'warn', 'error')),
  tahap   text        not null,
  pesan   text        not null,
  detail  jsonb
);
create index if not exists log_peristiwa_run_idx on public.log_peristiwa (run_id);

create table if not exists public.log_email (
  id          bigint      generated always as identity primary key,
  run_id      uuid        references public.log_run (id) on delete set null,
  waktu       timestamptz not null default now(),
  status      text        not null check (status in ('terkirim', 'gagal', 'dry-run')),
  penerima    text,
  subjek      text,
  ukuran_byte int,
  isi_html    text,
  error       text
);
create index if not exists log_email_run_idx on public.log_email (run_id);

create table if not exists public.hasil_ai (
  id        bigint      generated always as identity primary key,
  run_id    uuid        not null references public.log_run (id) on delete cascade,
  jenis     text        not null check (jenis in ('emiten', 'pasar')),
  kelompok  int,
  model     text        not null,
  simbol    text[],
  isi       jsonb       not null,
  dibuat_at timestamptz not null default now()
);
create index if not exists hasil_ai_run_idx on public.hasil_ai (run_id);

-- Hubungkan konsensus harian dengan run yang menghasilkannya.
alter table public.analisis_harian
  add column if not exists run_id uuid references public.log_run (id) on delete set null;

alter table public.log_run       enable row level security;
alter table public.log_peristiwa enable row level security;
alter table public.log_email     enable row level security;
alter table public.hasil_ai      enable row level security;
