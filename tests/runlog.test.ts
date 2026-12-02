import { describe, expect, it } from 'vitest';
import { errorMessage, RunLog } from '../src/runlog';

describe('RunLog', () => {
  it('mencatat peristiwa dengan level, tahap, dan detail', () => {
    const run = new RunLog();
    run.add('warn', 'data', 'gagal memuat BBCA', { error: 'HTTP 500' });
    expect(run.events).toHaveLength(1);
    expect(run.events[0]).toMatchObject({ level: 'warn', tahap: 'data', pesan: 'gagal memuat BBCA', detail: { error: 'HTTP 500' } });
  });

  it('guard mengembalikan hasil bila berhasil', async () => {
    const run = new RunLog();
    await expect(run.guard('db', 'simpan', async () => 42)).resolves.toBe(42);
    expect(run.events).toHaveLength(0);
  });

  it('guard mencatat peringatan dan tidak melempar saat gagal', async () => {
    const run = new RunLog();
    const out = await run.guard('db', 'simpan', async () => {
      throw new Error('relation tidak ada');
    });
    expect(out).toBeUndefined();
    expect(run.events[0]).toMatchObject({ level: 'warn', pesan: 'simpan gagal', detail: { error: 'relation tidak ada' } });
  });
});

describe('errorMessage', () => {
  it('mengambil pesan dari Error dan string dari nilai lain', () => {
    expect(errorMessage(new Error('x'))).toBe('x');
    expect(errorMessage('y')).toBe('y');
  });
});
