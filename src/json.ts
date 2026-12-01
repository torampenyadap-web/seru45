/** Ambil objek JSON dari keluaran model: buang blok <think>, pagar kode, dan teks di luar kurung kurawal. */
export function extractJson(text: string): unknown {
  const cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Tidak ada objek JSON');
  return JSON.parse(cleaned.slice(start, end + 1));
}

export const limitText = (value: unknown, max = 400): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

export const toNumberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
