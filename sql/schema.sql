-- Skema seru45. Jalankan sekali di Supabase SQL Editor (proyek wrixceqcvapuqktkmssa).
-- Aman dijalankan ulang. Tabel hanya diakses server lewat service role (melewati RLS).

create table if not exists public.riwayat_saham_harian (
  symbol    text        not null,
  timestamp timestamptz not null,
  open      numeric,
  high      numeric,
  low       numeric,
  close     numeric,
  volume    bigint,
  primary key (symbol, timestamp)
);

create table if not exists public.riwayat_saham_perjam (
  symbol    text        not null,
  timestamp timestamptz not null,
  open      numeric,
  high      numeric,
  low       numeric,
  close     numeric,
  volume    bigint,
  primary key (symbol, timestamp)
);

create table if not exists public.analisis_harian (
  tanggal      date        not null,
  symbol       text        not null,
  hasil        text        not null check (hasil in ('beli', 'tahan', 'jual', 'tidak sepakat')),
  votes        jsonb       not null,
  keyakinan    numeric,
  jumlah_model int         not null default 0,
  detail       jsonb,
  dibuat_at    timestamptz not null default now(),
  primary key (tanggal, symbol)
);

alter table public.riwayat_saham_harian enable row level security;
alter table public.riwayat_saham_perjam enable row level security;
alter table public.analisis_harian      enable row level security;
