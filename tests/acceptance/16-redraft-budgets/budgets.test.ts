import { afterAll, beforeAll, expect, test, type TestContext } from 'vitest';
import { compare, fingerprint, judgeLimit, judgeMachine, type LimitResult } from '../../../scripts/benchmark.mjs';
import { historyHome, idleRun, mergeBaseBuilt, percentiles, removeScratch, repo, startRun } from './helpers.ts';

type Start = Awaited<ReturnType<typeof startRun>>;
type Idle = Awaited<ReturnType<typeof idleRun>>;
type Side = { starts: Start[]; idles: Idle[] };
const HOURS = 3_600_000;
const machine = judgeMachine();
const sides: { change: Side; base: Side } = { change: { starts: [], idles: [] }, base: { starts: [], idles: [] } };
const limitRuns: { starts: Start[]; idles: Idle[] } = { starts: [], idles: [] };
let measuredOn: unknown;
let unbuilt: string | null = null;

async function alternated<T>(rounds: number, change: () => Promise<T>, base: () => Promise<T>): Promise<{ change: T[]; base: T[] }> {
  const taken = { change: [] as T[], base: [] as T[] };
  for (let round = 0; round < rounds; round++) {
    const order = round % 2 ? (['base', 'change'] as const) : (['change', 'base'] as const);
    for (const side of order) taken[side].push(await (side === 'change' ? change() : base()));
  }
  return taken;
}

beforeAll(async () => {
  if (machine.status !== 'PASS') return;
  let base: string;
  try {
    base = mergeBaseBuilt();
  } catch (error) {
    unbuilt = (error as Error).message;
    return;
  }
  await alternated(1, () => startRun(repo), () => startRun(base));
  const starts = await alternated(20, () => startRun(repo), () => startRun(base));
  sides.change.starts = starts.change;
  sides.base.starts = starts.base;
  for (let k = 0; k < 5; k++) limitRuns.starts.push(await startRun(repo));
  const history = { change: historyHome(repo), base: historyHome(base) };
  await alternated(1, () => idleRun(repo, history.change), () => idleRun(base, history.base));
  const idles = await alternated(5, () => idleRun(repo, history.change), () => idleRun(base, history.base));
  sides.change.idles = idles.change;
  sides.base.idles = idles.base;
  limitRuns.idles = idles.change;
  measuredOn = fingerprint();
}, 4 * HOURS);

afterAll(removeScratch, 30 * 60_000);

function judged(ctx: TestContext, result: LimitResult): void {
  if (result.status === 'INCONCLUSIVE' || result.status === 'BLOCKED') ctx.skip(`${result.status} ${result.reason}`);
  expect(result, result.reason).toMatchObject({ status: 'PASS' });
}

function onReferenceMac(ctx: TestContext): void {
  if (machine.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${machine.reason}`);
  if (unbuilt !== null) ctx.skip(`BLOCKED the merge base with origin/main could not be checked out and built: ${unbuilt}`);
}

function p50Beside95(name: string, change: number[], base: number[]): { change: number; base: number } {
  const [now, then] = [percentiles(change), percentiles(base)];
  console.log(JSON.stringify({ reading: name, change: now, mergeBase: then }));
  return { change: now.p50, base: then.p50 };
}

const windows = (side: Side, reading: 'cpuMs' | 'residentBytes') => side.idles.flatMap((run) => run.windows.map((window) => window[reading]));

test('#16.6034dec3 cold start: deep hub run answers its first hook in under 500 ms on a reference Mac, and its p50 is no more than 50% above the merge base\'s', (ctx) => {
  onReferenceMac(ctx);
  judged(ctx, judgeLimit({ limit: 500, runs: limitRuns.starts.map((run) => run.coldMs), fingerprint: measuredOn, idle: limitRuns.starts.map((run) => run.idle) }));
  const cold = p50Beside95('hub cold start ms', sides.change.starts.map((run) => run.coldMs), sides.base.starts.map((run) => run.coldMs));
  expect(() => compare({ id: 'hub cold start', margin: 0.5, limits: {} }, { p50Ms: cold.change }, { p50Ms: cold.base }, ['p50Ms'])).not.toThrow();
});

test('#16.6034dec3 socket round trip: a hook request on the hub socket is answered in under 2 ms at p95 on a reference Mac, and its p50 is no more than 50% above the merge base\'s', (ctx) => {
  onReferenceMac(ctx);
  judged(ctx, judgeLimit({ limit: 2, runs: limitRuns.starts.map((run) => run.p95Ms), fingerprint: measuredOn, idle: limitRuns.starts.map((run) => run.idle) }));
  const roundTrip = p50Beside95('hub socket round trip ms, each run\'s p50', sides.change.starts.map((run) => run.p50Ms), sides.base.starts.map((run) => run.p50Ms));
  expect(() => compare({ id: 'hub socket round trip', margin: 0.5, limits: {} }, { p50Ms: roundTrip.change }, { p50Ms: roundTrip.base }, ['p50Ms'])).not.toThrow();
});

test('#16.6034dec3 idle CPU: the hub holding 30 days of history uses under 0.5% of one core on a reference Mac, and its p50 is no more than 50% above the merge base\'s', (ctx) => {
  onReferenceMac(ctx);
  judged(ctx, judgeLimit({ limit: 0.5, runs: limitRuns.idles.map((run) => run.cpuPercent), fingerprint: measuredOn, idle: limitRuns.idles.map((run) => run.idle) }));
  const cpu = p50Beside95('hub idle CPU ms a 7.5 s window', windows(sides.change, 'cpuMs'), windows(sides.base, 'cpuMs'));
  expect(() => compare({ id: 'hub idle CPU', margin: 0.5, limits: {} }, { cpuMs: cpu.change }, { cpuMs: cpu.base }, ['cpuMs'])).not.toThrow();
});

test('#16.6034dec3 resident memory: the hub holding 30 days of history stays under 150 MB resident on a reference Mac, and its p50 is no more than 50% above the merge base\'s', (ctx) => {
  onReferenceMac(ctx);
  judged(ctx, judgeLimit({ limit: 150_000_000, runs: limitRuns.idles.map((run) => run.residentBytes), fingerprint: measuredOn, idle: limitRuns.idles.map((run) => run.idle) }));
  const resident = p50Beside95('hub resident bytes', windows(sides.change, 'residentBytes'), windows(sides.base, 'residentBytes'));
  expect(() => compare({ id: 'hub resident memory', margin: 0.5, limits: {} }, { peakBytes: resident.change }, { peakBytes: resident.base }, ['peakBytes'])).not.toThrow();
});
