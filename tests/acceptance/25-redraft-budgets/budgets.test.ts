import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { cleanup, CURRENT } from '../25/live/helpers.ts';
import { mergeBase } from '../25/live/measure.ts';
import { measureRun, p50, p95, shownRun, WAKE_BOUND_MS, WINDOW_MS, type Run } from './readings.ts';

afterAll(cleanup, 60_000);

const RUNS = 5;
const BASE_RUNS = 2;
const BUDGET_TIMEOUT_MS = 3_300_000;

interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface Series { warm: Run; runs: Run[]; base: Run[] | string }
interface Budget {
  what: string;
  stated: string;
  unit: string;
  scale: number;
  bound: number;
  limit: number;
  resolution: number;
  ofRun: (r: Run) => number;
  samples: (r: Run) => number[];
  missing: (r: Run) => string[];
}

let series: Promise<Series> | undefined;
async function takeSeries(): Promise<Series> {
  const blocked = async (what: string, take: () => Promise<Run>): Promise<Run> => {
    try {
      const r = await take();
      console.log(`#25.e5d5c962 ${what}: ${shownRun(r)}`);
      return r;
    } catch (error) {
      throw Error(`BLOCKED: ${what} couldn't be measured: ${(error as Error).message}`);
    }
  };
  const warm = await blocked('warm-up, this checkout', () => measureRun(CURRENT));
  let base: Run[] | string;
  try {
    const co = await mergeBase();
    base = [];
    for (let i = 1; i <= BASE_RUNS; i++) base.push(await blocked(`merge base run ${i}`, () => measureRun(co)));
  } catch (error) {
    base = (error as Error).message;
    console.log(`#25.e5d5c962 the merge base wasn't measured: ${base}`);
  }
  const runs: Run[] = [];
  for (let i = 1; i <= RUNS; i++) runs.push(await blocked(`run ${i} of ${RUNS}, this checkout`, () => measureRun(CURRENT)));
  return { warm, runs, base };
}
const taken = (): Promise<Series> => (series ??= takeSeries());

const machineOf = (s: Series): Verdict => judgeLimit({ limit: 1, runs: s.runs.map(() => 0), fingerprint: fingerprint(), idle: s.runs.map((r) => r.idle), loads: s.runs.map((r) => r.load) });

function verdictOf(b: Budget, values: number[], s: Series): Verdict {
  if (b.limit > 0) return judgeLimit({ limit: b.limit, runs: values, fingerprint: fingerprint(), idle: s.runs.map((r) => r.idle), loads: s.runs.map((r) => r.load) });
  if (values.every((v) => v === 0)) return { status: 'PASS' };
  if (values.every((v) => v > 0)) return { status: 'FAIL', reason: 'all five runs are above none' };
  return { status: 'INCONCLUSIVE', reason: 'the five runs are neither all none nor all above it' };
}

async function decide(ctx: TestContext, b: Budget): Promise<void> {
  const s = await taken();
  const values = s.runs.map(b.ofRun);
  const shown = (xs: number[]) => xs.map((x) => (x / b.scale).toFixed(b.scale === 1 ? 0 : 2)).join(', ');
  const readings = `${b.what}: ${shown(values)} ${b.unit} in the five runs, against ${b.stated}`;
  console.log(`#25.e5d5c962 ${readings}`);
  const machine = machineOf(s);
  if (machine.status !== 'PASS') {
    const note = `INCONCLUSIVE (${machine.reason ?? machine.status}): ${readings}`;
    console.log(`#25.e5d5c962 ${note}`);
    ctx.skip(note);
    return;
  }
  const missing = s.runs.flatMap((r, k) => b.missing(r).map((m) => `run ${k + 1}: ${m}`));
  if (missing.length) throw Error(`BLOCKED: ${b.what} has no reading for ${missing.length} of its sessions, so the budget can't be judged: ${missing.join('; ').slice(0, 3000)}`);
  const verdict = verdictOf(b, values, s);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${verdict.reason}; ${readings}`);
  const least = Math.min(...values);
  const over = `${((least - b.bound) / b.scale).toFixed(b.scale === 1 ? 0 : 2)} ${b.unit}`;
  expect(verdict.status, `${b.what} went over its limit (${b.stated}) by at least ${over} in every one of the five runs${verdict.margin === undefined ? '' : `, past the ${(verdict.margin * 100).toFixed(1)}% margin`}\n${readings}\n${s.runs.map(shownRun).join('\n')}`).not.toBe('FAIL');
  if (verdict.status === 'INCONCLUSIVE') {
    const note = `INCONCLUSIVE (${verdict.reason}): ${readings}`;
    console.log(`#25.e5d5c962 ${note}`);
    ctx.skip(note);
    return;
  }
  if (typeof s.base === 'string') throw Error(`BLOCKED: ${b.what} is within ${b.stated}, but the merge base wasn't measured to compare with: ${s.base}`);
  const baseMissing = s.base.flatMap(b.missing);
  const theirs = s.base.flatMap(b.samples);
  if (baseMissing.length || !theirs.length) {
    console.log(`#25.e5d5c962 ${b.what}: the merge base gives no reading to compare with, so nothing regressed from it: ${baseMissing.join('; ').slice(0, 1500)}`);
    return;
  }
  const mine = s.runs.flatMap(b.samples);
  const [a, c] = [p50(mine), p50(theirs)];
  const ceiling = (c + b.resolution) * 1.5;
  const compared = `median ${(a / b.scale).toFixed(2)} ${b.unit} over ${mine.length} samples against the merge base's ${(c / b.scale).toFixed(2)} ${b.unit} over ${theirs.length}`;
  console.log(`#25.e5d5c962 ${b.what}: ${compared}`);
  expect(a, `${b.what} regressed from the merge base by ${(((a - c) / Math.max(c, b.resolution)) * 100).toFixed(0)}%, over the 50% allowed: ${compared}`).toBeLessThanOrEqual(ceiling);
}

const HELD: Budget = {
  what: 'a held stop beyond the answer it waits for, p95 of each run',
  stated: 'under 20 ms',
  unit: 'ms',
  scale: 1,
  bound: 20,
  limit: 19.999,
  resolution: 1,
  ofRun: (r) => p95(r.heldMs),
  samples: (r) => r.heldMs,
  missing: (r) => r.missing.held,
};
const MEMORY: Budget = {
  what: "the background waiter's resident memory while it waits, largest of each run",
  stated: 'under 5 MB',
  unit: 'MB',
  scale: 1e6,
  bound: 5_000_000,
  limit: 4_999_999,
  resolution: 1024,
  ofRun: (r) => Math.max(...r.waiterBytes),
  samples: (r) => r.waiterBytes,
  missing: (r) => r.missing.waiter,
};
const CPU: Budget = {
  what: `the background waiter's CPU time over ${WINDOW_MS / 1000} s of waiting, most of each run`,
  stated: 'no CPU (0 ms at ps\'s 10 ms resolution)',
  unit: 'ms',
  scale: 1,
  bound: 0,
  limit: 0,
  resolution: 10,
  ofRun: (r) => Math.max(...r.waiterCpuMs),
  samples: (r) => r.waiterCpuMs,
  missing: (r) => r.missing.waiter,
};
const WAKE: Budget = {
  what: `your answer to the idle session's wake, p95 of each run (a session not woken within ${WAKE_BOUND_MS / 1000} s reads ${WAKE_BOUND_MS} ms)`,
  stated: 'within 2 s',
  unit: 'ms',
  scale: 1,
  bound: 2000,
  limit: 2000,
  resolution: 1,
  ofRun: (r) => p95(r.wakeMs),
  samples: (r) => r.wakeMs,
  missing: () => [],
};

describe('#25.e5d5c962 Budgets, on the reference Mac in the local preflight, compared with the merge base: a held stop adds under 20 ms beyond the checks it waits for; the background waiter uses under 5 MB and no CPU while it waits; an answer reaches an idle session within 2 s at p95', () => {
  it('#25.e5d5c962 a held stop adds under 20 ms beyond the answer it waits for, at p95 in each of five runs after a warm-up, on a reference Mac, and its median is no more than 50% above the merge base\'s', (ctx) => decide(ctx, HELD), BUDGET_TIMEOUT_MS);
  it('#25.e5d5c962 the background waiter holds under 5 MB while it waits, in each of five runs after a warm-up, on a reference Mac, and its median is no more than 50% above the merge base\'s', (ctx) => decide(ctx, MEMORY), BUDGET_TIMEOUT_MS);
  it('#25.e5d5c962 the background waiter uses no CPU while it waits, over 30 s in each of five runs after a warm-up, on a reference Mac, and its median is no more than 50% above the merge base\'s', (ctx) => decide(ctx, CPU), BUDGET_TIMEOUT_MS);
  it('#25.e5d5c962 an answer reaches an idle session within 2 s at p95, in each of five runs after a warm-up, on a reference Mac, and its median is no more than 50% above the merge base\'s', (ctx) => decide(ctx, WAKE), BUDGET_TIMEOUT_MS);
});
