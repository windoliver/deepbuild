import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { PILE_GOLDEN, REPO, dropScratch, mergeBase, physics, physicsAtBase, physicsHere, pile, show, type JsonObject } from './helpers.ts';

const ID = '#3443.56d96881';
const LIMIT = 1.05;
const STEPS = 600;
const FIRST_CALLS = 4;
const MAX_CALLS = 400;
const RUN_TARGET_MS = 3000;
const RUNS = 5;

const os = process.getBuiltinModule('node:os');
const CORES = os.cpus().length;
const PLANTED_LOAD = 2 * CORES + 1;
Object.defineProperty(os, 'loadavg', { value: () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], configurable: true, writable: true });
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

afterAll(() => dropScratch());

const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(0.95 * xs.length) - 1)]!;

function stepP95(bin: string, world: JsonObject, calls: number): number {
  const replies = physics(bin, Array.from({ length: calls }, () => ({ call: 'time', world, steps: STEPS })));
  const ms: number[] = [];
  for (const r of replies) {
    const steps = r['ms'];
    if (r['ok'] !== true || !Array.isArray(steps) || steps.length !== STEPS) throw Error(`${bin}: a time call over ${STEPS} steps answered ${show(r).slice(0, 500)}`);
    for (const x of steps) {
      if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) throw Error(`${bin}: a step's time ${show(x)} isn't a time`);
      ms.push(x);
    }
  }
  return p95(ms);
}

function ratio(k: number, here: string, base: string, world: JsonObject, calls: number): number {
  const first = k % 2 === 0 ? here : base;
  const second = k % 2 === 0 ? base : here;
  const a = stepP95(first, world, calls);
  const b = stepP95(second, world, calls);
  const [mine, theirs] = k % 2 === 0 ? [a, b] : [b, a];
  if (!(theirs > 0)) throw Error(`the merge base's step p95 reads ${theirs} ms, not a time`);
  return mine / theirs;
}

const quiet = (): Load[] => Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
const spare = (): number[] => Array.from({ length: RUNS }, () => CORES * 1000);

function fitNow(b: Benchmark, machine: Record<string, unknown>): Verdict {
  return b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: quiet(), idle: spare() });
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} Budget: a step's p95 on the #2012 pile of twelve boxes and a ball, this build over the merge base, judged on each run's idle cores`, () => {
  it(`${ID} a step's p95 on the pile of twelve boxes and a ball reads within its margin of the merge base: five runs of this build's p95 over the merge base's, each at most 1.05`, async (ctx: TestContext) => {
    const b = await benchmark();
    const before = fitNow(b, b.fingerprint());
    if (before.status !== 'PASS') ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now: ${before.reason ?? before.status}`);
    const here = physicsHere('release');
    expect(here.error, 'the release deep-physics builds here').toBe('');
    const sha = mergeBase();
    const base = physicsAtBase('release');
    expect(base.error, `the release deep-physics builds at the merge base ${sha.slice(0, 12)}`).toBe('');
    const world = pile();
    ratio(1, here.bin, base.bin, world, FIRST_CALLS);
    const at = performance.now();
    ratio(0, here.bin, base.bin, world, FIRST_CALLS);
    const warmMs = performance.now() - at;
    const calls = Math.min(MAX_CALLS, Math.max(FIRST_CALLS, Math.ceil((FIRST_CALLS * RUN_TARGET_MS) / Math.max(1, warmMs))));
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const runs = Array.from({ length: RUNS }, (_, k) => {
      const start = os.loadavg()[0]!;
      const mark = b.idleMark();
      const r = ratio(k, here.bin, base.bin, world, calls);
      idle.push(b.idleSince(mark));
      loads.push({ start, end: os.loadavg()[0]! });
      return r;
    });
    const machine = b.fingerprint();
    const v = b.judgeLimit({ limit: LIMIT, runs, fingerprint: machine, loads, idle });
    const told = `the step p95 of ${PILE_GOLDEN}'s world (${calls} time calls of ${STEPS} steps a side a run), this build over the merge base ${sha.slice(0, 12)}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${LIMIT}, cores idle over each ${coresShown(idle)} of ${CORES}, one-minute load planted at ${PLANTED_LOAD} (${loads.map((l) => `${l.start}-${l.end}`).join(', ')}): ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(told);
    expect(v.status, told).not.toBe('FAIL');
    expect(v.status, told).not.toBe('BLOCKED');
    if (v.status !== 'PASS') {
      const fit = fitNow(b, machine).status === 'PASS';
      const spared = idle.every((c) => c !== null && c >= 1000);
      if (fit && spared) expect(v.status, `on a fit reference Mac with every run leaving a core or more idle, ${v.status} means the judge read the one-minute load: ${told}`).toBe('PASS');
      ctx.skip(`INCONCLUSIVE ${told}`);
    }
    // deadline: first release builds of Rapier here and at the merge base, then about a minute of timed runs
  }, 1_020_000);
});
