import { availableParallelism } from 'node:os';
import { judgeLimit } from '../../../../scripts/benchmark.mjs';

const idleFromLoad = (load) => Math.max(0, Math.round((availableParallelism() - Math.max(load?.start ?? 0, load?.end ?? 0)) * 1000));

export function judgeReadingTheLoad({ limit, runs, fingerprint, loads }) {
  const idle = Array.isArray(loads) ? loads.map(idleFromLoad) : undefined;
  return judgeLimit({ limit, runs, fingerprint, loads, idle });
}
