import { randomUUID } from 'node:crypto';

export type Level = 'info' | 'warn' | 'error';

export interface LogEvent {
  waktu: string;
  level: Level;
  tahap: string;
  pesan: string;
  detail?: unknown;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Pencatat satu run. `pesan` ikut tercetak ke konsol (log Actions publik, jadi tanpa data sensitif);
 * `detail` hanya disimpan ke database.
 */
export class RunLog {
  readonly id = randomUUID();
  readonly mulai = new Date();
  readonly events: LogEvent[] = [];

  add(level: Level, tahap: string, pesan: string, detail?: unknown) {
    this.events.push({ waktu: new Date().toISOString(), level, tahap, pesan, detail });
    console.log(`[${tahap}] ${pesan}`);
  }

  /** Jalankan langkah opsional (mis. tulis ke DB): kegagalan dicatat sebagai peringatan, tidak menghentikan run. */
  async guard<T>(tahap: string, label: string, fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await fn();
    } catch (e) {
      this.add('warn', tahap, `${label} gagal`, { error: errorMessage(e) });
      return undefined;
    }
  }
}
