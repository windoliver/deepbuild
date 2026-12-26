import type { Plant } from './plant.js';
import type { Starts } from './starts.js';
import { turnEnded } from './turn-ended.js';

const SOON_MS = 5 * 60_000;

export interface Pass { busy: boolean; read: boolean }

interface RunAwakeOptions {
  raw(query: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  starts(): Pick<Starts, 'sessionOfRun'>;
  awake?(run: string, on: boolean): void;
  now(): number;
  plant: Plant | undefined;
}

export class RunAwake {
  private readonly held = new Set<string>();
  private readonly busyAt = new Map<string, number>();
  constructor(private readonly o: RunAwakeOptions) {}

  get holds(): boolean {
    return this.held.size > 0;
  }

  soon(at: number | null): boolean {
    return at !== null && Math.abs(at - this.o.now()) <= SOON_MS;
  }

  async attempting(ask: string, attempts: Iterable<{ run: string; ended: unknown }>): Promise<boolean> {
    for (const a of attempts) {
      if (a.ended) continue;
      const session = this.o.starts().sessionOfRun(a.run);
      const stop = session ? await turnEnded(this.o.raw, session) : undefined;
      if (stop?.blocked && !this.soon(stop.resets)) continue;
      this.keep(ask, true);
      return true;
    }
    return false;
  }

  async during(ask: string, pass: (seen: Pass) => Promise<void>): Promise<void> {
    const seen: Pass = { busy: false, read: false };
    try { await pass(seen); } finally { this.passed(ask, seen); }
  }

  private passed(ask: string, { busy, read }: Pass): void {
    if (this.o.plant === 'awake-while-a-run-exists') return this.keep(ask, true);
    const now = this.o.now();
    if (busy) this.busyAt.set(ask, now);
    this.keep(ask, busy || (!read && now - (this.busyAt.get(ask) ?? -Infinity) < SOON_MS));
  }

  private keep(ask: string, on: boolean): void {
    if (this.o.plant === 'awake-for-checks-alone') return;
    if (on) this.held.add(ask);
    else this.held.delete(ask);
    this.o.awake?.(ask, on);
  }
}
