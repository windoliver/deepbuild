import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';
import { REPO } from './hub.ts';

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
export const CORES = os.cpus().length;
export const PLANTED_LOAD = CORES + 4;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
export interface Timed { label: string; once(): Promise<number> }

const RUNS = 5;
const WARM_PAIRS = 16;
const SIDE_MS = 1000;
const MOST_CALLS = 262_144;

const benchmark = async (): Promise<Benchmark> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

const ones = (): number[] => Array.from({ length: RUNS }, () => 1);

function fit(b: Benchmark, machine: Record<string, unknown>): Verdict {
  return b.judgeLimit({
    limit: 2, runs: ones(), fingerprint: machine,
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => 2000),
  });
}

function counts(b: Benchmark, machine: Record<string, unknown>, loads: Load[], idle: (number | null)[]): Verdict {
  return b.judgeLimit({ limit: 2, runs: ones(), fingerprint: machine, loads, idle });
}

export async function onReference(ctx: TestContext, what: string): Promise<void> {
  const b = await benchmark();
  const now = fit(b, b.fingerprint());
  if (now.status === 'PASS') return;
  const told = `INCONCLUSIVE: ${what} not timed: this machine can't count a timing run: ${now.reason ?? now.status}`;
  console.log(told);
  ctx.skip(told);
}

async function pairs(k: number, measured: Timed, reference: Timed): Promise<{ mine: number; theirs: number }> {
  let mine = 0;
  let theirs = 0;
  for (let i = 0; i < k; i++) {
    if (i % 2 === 0) {
      mine += await measured.once();
      theirs += await reference.once();
    } else {
      theirs += await reference.once();
      mine += await measured.once();
    }
  }
  return { mine, theirs };
}

async function sized(measured: Timed, reference: Timed): Promise<number> {
  for (let k = 4; ; k *= 2) {
    const { theirs } = await pairs(k, measured, reference);
    if (theirs >= SIDE_MS || k >= MOST_CALLS) return k;
  }
}

const perCall = (ms: number, k: number): string => (ms / k).toFixed(3);
const coresShown = (cores: number | null): string => (cores === null ? 'idle cores unread' : `${(cores / 1000).toFixed(2)} cores idle`);

export async function judgeRatio(ctx: TestContext, what: string, limit: number, measured: Timed, reference: Timed): Promise<void> {
  const b = await benchmark();
  await pairs(WARM_PAIRS, measured, reference);
  const k = await sized(measured, reference);
  await pairs(k, measured, reference);
  const runs: number[] = [];
  const idle: (number | null)[] = [];
  const loads: Load[] = [];
  const shown: string[] = [];
  for (let r = 0; r < RUNS; r++) {
    const start = os.loadavg()[0]!;
    const mark = b.idleMark();
    const { mine, theirs } = await pairs(k, measured, reference);
    const cores = b.idleSince(mark);
    const end = os.loadavg()[0]!;
    idle.push(cores);
    loads.push({ start, end });
    runs.push(mine / theirs);
    shown.push(`run ${r + 1}: ${measured.label} ${perCall(mine, k)} ms a call and ${reference.label} ${perCall(theirs, k)} ms a call over ${k} calls each, taken in turn, ${(mine / theirs).toFixed(3)} times, ${coresShown(cores)}, one-minute load ${start.toFixed(1)} to ${end.toFixed(1)}`);
  }
  const machine = b.fingerprint();
  const fitNow = fit(b, machine);
  const verdict = b.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const told = `${what}, within ${limit} times: ${shown.join('; ')}; on ${String(machine['model'])} macOS ${String(machine['macosBuild'])} with ${CORES} cores: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, `FAIL ${told}`).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  const counted = fitNow.status === 'PASS' && idle.every((cores) => cores !== null && cores >= 1000);
  if (counted) {
    const these = counts(b, machine, loads, idle);
    expect(these.status, `on a fit reference Mac, with a core or more idle over each of the five runs, the judge counted none of these runs (${these.reason ?? these.status}): ${told}`).toBe('PASS');
  }
  if (verdict.status !== 'INCONCLUSIVE') throw Error(`BLOCKED: the judge read ${verdict.status}: ${told}`);
  ctx.skip(`INCONCLUSIVE ${told}`);
}
