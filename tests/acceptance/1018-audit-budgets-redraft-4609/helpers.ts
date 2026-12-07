import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../1018/redraft-ac6/helpers.ts';
import { RUNS, type Judged, type Load } from '../1018-audit-budgets/helpers.ts';

export type Idle = number | null;
export interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: Idle[] }): Judged;
}
export const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

const SHORTEST_COUNTED_SPAN_MS = 100;

interface CoreTicks { idle: number; all: number }
export interface CounterReading { cores: CoreTicks[]; atNs: bigint }

export function readCounters(): CounterReading {
  let cores: CoreTicks[] = [];
  try {
    cores = cpus().map(({ times }) => ({ idle: times.idle, all: times.user + times.nice + times.sys + times.irq + times.idle }));
  } catch {
    cores = [];
  }
  return { cores, atNs: process.hrtime.bigint() };
}

export function coresIdleBetween(start: CounterReading, end: CounterReading): Idle {
  if (start.cores.length === 0 || end.cores.length !== start.cores.length) return null;
  if (Number(end.atNs - start.atNs) / 1e6 < SHORTEST_COUNTED_SPAN_MS) return null;
  const share = start.cores.reduce((sum, first, k) => {
    const all = end.cores[k]!.all - first.all;
    return sum + (all > 0 ? (end.cores[k]!.idle - first.idle) / all : 0);
  }, 0);
  const idle = Math.round(1000 * share);
  return Number.isFinite(idle) && idle >= 0 ? idle : null;
}

export const idleShown = (idle: readonly Idle[]): string => `cores idle over each run ${idle.map((i) => (i === null ? 'unread' : (i / 1000).toFixed(2))).join(', ')}`;

// deadline: the machine's fingerprint is read again only until the counters cover a span they resolve, so unreadable counters end as INCONCLUSIVE rather than a hang
const GATE_NS = 10_000_000_000n;

export interface Fit { machine: Record<string, unknown>; idle: Idle; unfit: string | null }
export function fit({ fingerprint, judgeLimit }: Benchmark): Fit {
  const until = process.hrtime.bigint() + GATE_NS;
  const start = readCounters();
  let machine = fingerprint();
  let idle = coresIdleBetween(start, readCounters());
  while (idle === null && process.hrtime.bigint() < until) {
    machine = fingerprint();
    idle = coresIdleBetween(start, readCounters());
  }
  const now = loadavg()[0]!;
  const verdict = judgeLimit({
    limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine,
    loads: Array.from({ length: RUNS }, () => ({ start: now, end: now })), idle: Array.from({ length: RUNS }, () => idle),
  });
  return { machine, idle, unfit: verdict.status === 'PASS' ? null : verdict.reason ?? verdict.status };
}
