import type { GateOptions } from './gate-options.js';
import { ulidTime } from './wire.js';

type Host = Pick<GateOptions, 'slept' | 'busy' | 'load' | 'now' | 'stopping' | 'ended'>;
interface Paused { slept?: { run: string; ms: number }; loaded?: unknown; runs: string[] }

const chains = new WeakMap<Host, Promise<unknown>>();

export function afterSleep(o: Host, e: Paused, run: string, again: () => Promise<string>, waitMs: number, pollMs: number): Promise<string> | undefined {
  const ms = e.loaded || e.slept || !o.slept ? 0 : o.slept(ulidTime(run.slice(4)), o.now());
  if (ms <= 0) return undefined;
  e.slept = { run, ms };
  const alone = (chains.get(o) ?? Promise.resolve()).then(async () => {
    const loaded = (): boolean => { const m = o.load?.(); return m !== undefined && m.load > m.cores; };
    for (const until = o.now() + waitMs; (o.busy?.() ?? 0) > 0 || loaded();) {
      if (o.stopping()) return 'stopped';
      if (o.now() >= until) return 'uncounted';
      await new Promise((done) => setTimeout(done, pollMs));
    }
    const rerun = await again();
    e.runs.push(rerun);
    return o.ended(rerun);
  });
  chains.set(o, alone.catch(() => undefined));
  return alone;
}

export const sleptReason = (check: string, s: { run: string; ms: number }): string =>
  `${check}'s ${s.run} was going when the machine slept ${s.ms >= 3_600_000 ? `${+(s.ms / 3_600_000).toFixed(1)} h` : `${Math.ceil(s.ms / 60_000)} min`} and counts as neither a pass nor a failure; its rerun alone decides`;
