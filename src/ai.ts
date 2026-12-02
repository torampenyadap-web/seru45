import { fetchRetry } from './http';
import type { Answer } from './types';

const BASE = 'https://openrouter.ai/api/v1';
const num = (name: string, fallback: number) => Number(process.env[name] || fallback);

interface ModelInfo {
  id: string;
  pricing?: { prompt?: string; completion?: string };
}

// Model gratis yang pernah memberi jawaban valid; dicoba lebih dulu. OPENROUTER_MODELS menimpa daftar ini.
const DEFAULT_PRIORITY = [
  'nvidia/nemotron-3.5-super-vl:free',
  'particle-ai/particle-1:free',
  'recursive/flint-v1.0:free',
];

let freeModels: string[] | null = null;
// Tier gratis OpenRouter: 50 permintaan/hari (1000 bila saldo >= 10 kredit). Setiap permintaan dihitung, gagal atau dibatalkan.
let requestsSent = 0;
const failures = new Map<string, number>();

// Hanya kategori kegagalan yang dicatat (tanpa isi respons) karena log Actions publik.
const reasonOf = (e: unknown) => {
  const msg = e instanceof Error ? e.message : '';
  if (/^HTTP \d+/.test(msg)) return msg.slice(0, 8);
  if (/abort|timeout/i.test(msg)) return 'timeout';
  if (/JSON|Emiten hilang|Field|Ringkasan|Tidak ada objek/i.test(msg)) return 'format';
  return msg.startsWith('Batas') ? 'batas' : 'lain';
};

export const aiStats = () => ({ requests: requestsSent, gagal: Object.fromEntries(failures) });

async function listFreeModels(): Promise<string[]> {
  if (freeModels) return freeModels;
  const custom = (process.env.OPENROUTER_MODELS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  let dynamic: string[] = [];
  try {
    const json = (await (await fetchRetry(`${BASE}/models`, {}, 1)).json()) as { data?: ModelInfo[] };
    dynamic = (json.data ?? [])
      .filter((m) => Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0)
      .map((m) => m.id)
      .filter((id) => id.endsWith(':free'));
  } catch {
    console.log('[ai] daftar model gratis gagal diambil');
  }
  // Bila daftar model berhasil diambil, buang prioritas yang sudah tidak tersedia agar permintaan tidak terbuang.
  const priority = (custom.length ? custom : DEFAULT_PRIORITY).filter((id) => dynamic.length === 0 || dynamic.includes(id));
  freeModels = [...new Set([...priority, ...dynamic])];
  return freeModels;
}

async function attempt<T>(model: string, prompt: string, parse: (text: string) => T, signal: AbortSignal): Promise<Answer<T>> {
  if (requestsSent >= num('OPENROUTER_MAX_REQUESTS', 45)) throw new Error('Batas permintaan per run tercapai');
  requestsSent++;
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY ?? ''}`,
      'Content-Type': 'application/json',
      'X-Title': 'seru45',
    },
    body: JSON.stringify({
      model,
      max_tokens: num('OPENROUTER_MAX_TOKENS', 6000),
      temperature: 0.3,
      reasoning: { exclude: true },
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const content = ((await res.json()) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('Jawaban kosong');
  return { model, value: parse(content) };
}

/**
 * Tembak model gratis per gelombang (serentak), kumpulkan jawaban VALID dari model berbeda
 * sampai `need` terpenuhi atau waktu habis.
 */
export async function askModels<T>(
  prompt: string,
  parse: (text: string) => T,
  deadline: number,
  need = 3,
): Promise<Answer<T>[]> {
  const models = await listFreeModels();
  const width = num('OPENROUTER_CONCURRENCY', 4);
  const waveMs = num('OPENROUTER_WAVE_TIMEOUT_MS', 120000);
  const answers: Answer<T>[] = [];

  for (let i = 0; i < models.length && answers.length < need; i += width) {
    const remaining = deadline - Date.now();
    if (remaining < 5000) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(waveMs, remaining - 1000));
    const results = await Promise.allSettled(
      models.slice(i, i + width).map(async (model) => {
        const answer = await attempt(model, prompt, parse, controller.signal);
        if (answers.length < need) answers.push(answer);
        if (answers.length >= need) controller.abort();
      }),
    );
    clearTimeout(timer);
    for (const r of results) {
      if (r.status === 'rejected') failures.set(reasonOf(r.reason), (failures.get(reasonOf(r.reason)) ?? 0) + 1);
    }
  }
  console.log(`[ai] ${answers.length}/${need} jawaban (${answers.map((a) => a.model).join(', ') || '-'}), gagal: ${[...failures].map(([k, v]) => `${k}×${v}`).join(', ') || '-'}`);
  return answers;
}
