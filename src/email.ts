import nodemailer from 'nodemailer';
import type { Answer, Consensus, MarketView, Snapshot, StockCall } from './types';

export interface BatchResult {
  symbols: string[];
  answers: Answer<StockCall[]>[];
}

export interface ReportInput {
  tanggal: string;
  ihsg: Snapshot | null;
  snapshots: Snapshot[];
  consensus: Consensus[];
  batches: BatchResult[];
  market: Answer<MarketView>[];
  gagalData: string[];
  durasiMenit: number;
}

// Semua teks dari AI dan sumber luar di-escape: tidak ada HTML dari model yang dirender apa adanya.
export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Gaya lewat kelas CSS (bukan inline) agar email tetap di bawah batas ~102 KB Gmail sebelum dipotong.
const CLASS_OF = { beli: 'beli', jual: 'jual', tahan: 'tahan', 'tidak sepakat': 'na' } as const;

const STYLE = `<style>
body{font-family:Arial,sans-serif;color:#333;margin:0}
.w{max-width:760px;margin:0 auto;padding:20px}
.hd{background:#0369a1;color:#fff;padding:16px 22px;border-radius:8px}
.h{color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:6px;margin:26px 0 8px}
table{border-collapse:collapse;width:100%}
td,th{padding:5px 8px;border-bottom:1px solid #e2e8f0;font-size:13px;text-align:left}
th{background:#f1f5f9}
.up,.beli{color:#15803d}.down,.jual{color:#b91c1c}.tahan{color:#a16207}.na{color:#64748b}
.b{text-transform:uppercase;font-weight:bold}
.m{font-size:12px;color:#64748b}
</style>`;

const pct = (n: number | null) =>
  n === null ? '-' : `<span class="${n >= 0 ? 'up' : 'down'}">${n >= 0 ? '+' : ''}${n.toFixed(2)}%</span>`;

const badge = (label: keyof typeof CLASS_OF) => `<span class="b ${CLASS_OF[label]}">${esc(label)}</span>`;

const h3 = (title: string) => `<h3 class="h">${esc(title)}</h3>`;

const table = (head: string[], rows: string[][]) =>
  `<table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</table>`;

function marketSection(input: ReportInput): string {
  const ihsg = input.ihsg
    ? `<p>IHSG: <strong>${input.ihsg.close.toLocaleString('id-ID')}</strong> (${pct(input.ihsg.chg1d)} hari ini, ${pct(input.ihsg.chg5d)} 5 hari)</p>`
    : '<p>Data IHSG tidak tersedia.</p>';
  const views = input.market.length
    ? input.market
        .map((m) => `<p style="margin:8px 0"><em>${esc(m.model)}</em>: ${esc(m.value.ringkasan)}${
          m.value.perhatian.length ? `<br>Perhatian: ${m.value.perhatian.map(esc).join('; ')}` : ''}</p>`)
        .join('')
    : '<p>Ringkasan pasar AI tidak tersedia.</p>';
  return h3('Gambaran Pasar') + ihsg + views;
}

function consensusSection(input: ReportInput): string {
  const bySymbol = new Map(input.snapshots.map((s) => [s.symbol, s]));
  const rows = input.consensus.map((c) => {
    const s = bySymbol.get(c.symbol);
    return [
      `<strong>${esc(c.symbol)}</strong>`,
      s ? s.close.toLocaleString('id-ID') : '-',
      pct(s?.chg1d ?? null),
      badge(c.hasil),
      `${c.votes.beli}/${c.votes.tahan}/${c.votes.jual} (${c.jumlahModel} model)`,
      c.keyakinan === null ? '-' : `${c.keyakinan}%`,
    ];
  });
  return h3('Konsensus Sinyal LQ45') +
    '<p class="m">Suara per emiten: beli/tahan/jual dari 3 model AI gratis.</p>' +
    table(['Emiten', 'Harga', '1 hari', 'Konsensus', 'Suara', 'Keyakinan'], rows);
}

function moversSection(snapshots: Snapshot[]): string {
  const sorted = snapshots.filter((s) => s.chg1d !== null).sort((a, b) => (b.chg1d ?? 0) - (a.chg1d ?? 0));
  const list = (items: Snapshot[]) => items.map((s) => `${esc(s.symbol)} ${pct(s.chg1d)}`).join(' · ') || '-';
  const spikes = snapshots.filter((s) => (s.volRatio ?? 0) >= 2).map((s) => `${esc(s.symbol)} (${s.volRatio}x)`);
  return h3('Pergerakan Terbesar') +
    `<p>Naik: ${list(sorted.slice(0, 5))}</p><p>Turun: ${list(sorted.slice(-5).reverse())}</p>` +
    `<p>Lonjakan volume (≥2x rata-rata): ${spikes.join(', ') || '-'}</p>`;
}

function dividendSection(snapshots: Snapshot[]): string {
  const rows = snapshots
    .filter((s) => s.yield12bln !== null && s.dividenTerakhir)
    .sort((a, b) => (b.yield12bln ?? 0) - (a.yield12bln ?? 0))
    .slice(0, 10)
    .map((s) => [esc(s.symbol), `${s.yield12bln}%`, esc(s.dividenTerakhir?.amount), esc(s.dividenTerakhir?.tanggal)]);
  return h3('Dividen (Riwayat 12 Bulan)') +
    (rows.length ? table(['Emiten', 'Yield 12 bln', 'Dividen terakhir', 'Tanggal'], rows) : '<p>Tidak ada data dividen.</p>');
}

function detailSection(input: ReportInput): string {
  const calls = new Map<string, { model: string; call: StockCall }[]>();
  for (const b of input.batches) {
    for (const a of b.answers) {
      for (const call of a.value) calls.set(call.symbol, [...(calls.get(call.symbol) ?? []), { model: a.model, call }]);
    }
  }
  const rows = input.consensus.flatMap((c) =>
    (calls.get(c.symbol) ?? []).map(({ model, call }, i) => [
      i === 0 ? `<strong>${esc(c.symbol)}</strong>` : '',
      `<small>${esc(model)}</small>`,
      badge(call.sinyal),
      `${esc(call.alasan)}<br><small>Risiko: ${esc(call.risiko)} · S ${esc(call.support ?? '-')} / R ${esc(call.resistance ?? '-')}</small>`,
    ]),
  );
  return h3('Analisis Per Model') + table(['Emiten', 'Model', 'Sinyal', 'Alasan'], rows);
}

function footerSection(input: ReportInput): string {
  const short = input.batches.filter((b) => b.answers.length < 3).length;
  const notes = [
    `Durasi proses: ${input.durasiMenit} menit.`,
    short ? `${short} dari ${input.batches.length} kelompok emiten mendapat kurang dari 3 jawaban model.` : '',
    input.gagalData.length ? `Data gagal diambil: ${input.gagalData.map(esc).join(', ')}.` : '',
    'Analisis ini dihasilkan model AI gratis untuk tujuan edukasi dan bukan saran investasi.',
  ].filter(Boolean);
  return h3('Catatan') + `<ul class="m">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>`;
}

export function renderReport(input: ReportInput) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${STYLE}</head><body><div class="w">
<div class="hd"><h2 style="margin:0">Analisis Harian LQ45</h2><p style="margin:4px 0 0;font-size:13px">${esc(input.tanggal)}</p></div>
${marketSection(input)}${consensusSection(input)}${moversSection(input.snapshots)}${dividendSection(input.snapshots)}${detailSection(input)}${footerSection(input)}
</div></body></html>`;
  const up = input.consensus.filter((c) => c.hasil === 'beli').length;
  const down = input.consensus.filter((c) => c.hasil === 'jual').length;
  return {
    subject: `Analisis LQ45 ${input.tanggal}: ${up} beli, ${down} jual`,
    html,
    text: `Analisis LQ45 ${input.tanggal}. Buka versi HTML untuk laporan lengkap.`,
  };
}

export const emailTarget = () => process.env.SMTP_TARGET_EMAIL || process.env.SMTP_USER || '';

export async function sendEmail(message: { subject: string; html: string; text: string }) {
  const user = process.env.SMTP_USER ?? '';
  const to = emailTarget();
  if (!user || !process.env.SMTP_PASS || !to) throw new Error('SMTP_USER / SMTP_PASS / SMTP_TARGET_EMAIL belum lengkap');
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user, pass: process.env.SMTP_PASS.replace(/\s/g, '') },
  });
  await transport.sendMail({ from: process.env.SMTP_FROM || user, to, ...message });
}
