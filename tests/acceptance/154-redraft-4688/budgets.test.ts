import { CORES, PINNED_LOAD, oneMinuteLoad } from './pin.ts';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, type TestContext } from 'vitest';
import {
  ID, REPO, cacheOf, deepJob, eventsAfter, isDone, jobArgs, lastPos, openWorld, processStarts, renderSix, score, show, stemOf, toolStarts,
  type Outcome, type World,
} from './world.ts';

const RUNS = 5;
const RENDER_LIMIT_MS = 60_000;
const CACHED_LIMIT_MS = 600;
const SHORTEST_CACHED_RUN_MS = 300;
const FEWEST_CACHED_ROUNDS = 3;

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface IdleMark { at: number; ticks: unknown }
interface Reference { model: string; chip: string; memoryBytes: number }
interface Benchmark {
  references: Reference[];
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Judged;
}
interface Readings { runs: number[]; loads: Load[]; idle: (number | null)[] }

const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const took = (t0: number): number => performance.now() - t0;
const fixed = (xs: readonly number[]): string => `[${xs.map((x) => x.toFixed(1)).join(', ')}]`;
const shownReadings = (r: Readings): string =>
  `runs ${fixed(r.runs)} ms; idle ${JSON.stringify(r.idle)} thousandths of a core; one-minute loads ${r.loads.map(({ start, end }) => `${start}→${end}`).join(', ')} (pinned at ${PINNED_LOAD} on ${CORES} cores)`;

async function judged(ctx: TestContext, what: string, limit: number, r: Readings): Promise<void> {
  const { fingerprint, judgeLimit, references } = await benchmark();
  const machine = fingerprint();
  const { runs, loads, idle } = r;
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const fit = references.some((ref) => machine.model === ref.model && machine.chip === ref.chip && machine.memoryBytes === ref.memoryBytes)
    && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
  const shown = shownReadings(r);
  console.log(`${ID} ${what}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; ${shown}; machine ${show(machine, 400)}`);
  if (verdict.status === 'BLOCKED') expect.fail(`BLOCKED: ${verdict.reason}; ${shown}`);
  expect(verdict.status, `FAIL ${what}: ${verdict.reason ?? ''}; ${shown}`).not.toBe('FAIL');
  if (verdict.status === 'INCONCLUSIVE') {
    const counted = fit && idle.every((cores) => cores !== null && cores >= 1000);
    expect(counted ? verdict.status : 'not counted here', `${what}: on a fit reference Mac with every run leaving a core or more idle, the judge reads INCONCLUSIVE, so it read the one-minute load or the runs straddle the limit: ${verdict.reason}; ${shown}`).not.toBe('INCONCLUSIVE');
    ctx.skip(`INCONCLUSIVE ${verdict.reason}; ${shown}`);
    return;
  }
  expect(verdict.status, `${what}: ${verdict.reason ?? ''}; ${shown}`).toBe('PASS');
}

let world: World;
beforeAll(async () => {
  world = await openWorld();
// deadline: starting the hub and deep mcp and installing deepbuild/score, its tool qualifying once
}, 240_000);

function allMissed(outcomes: readonly Outcome[], names: readonly string[], what: string): void {
  const bad = outcomes.flatMap((o, k) => (isDone(o) && cacheOf(o) === 'miss' && /^[0-9a-f]{64}$/.test(String(stemOf(o))) ? [] : [`${names[k]}: ${o.text.slice(0, 600)}`]));
  expect(bad, `${what}: deep_job runs score.render on score-render@1.0.0 for each of the six stems, done, a cache miss, with its stem by hash`).toEqual([]);
}

describe(`${ID} budgets on the reference Mac: a 60 s, six-stem score, a cached stem, and the job off the UI thread`, () => {
  it(`${ID} a 60 s, six-stem score renders in under 60 s on the reference Mac's CPU, each stem a process of its own while the hub keeps answering, judged on five runs after a warm-up`, async (ctx: TestContext) => {
    const { idleMark, idleSince } = await benchmark();
    const timed = async (seed: string): Promise<{ ms: number; idle: number | null; load: Load }> => {
      const stems = score(seed);
      const names = stems.map((s) => s.name);
      const after = await lastPos(world);
      const start = oneMinuteLoad();
      const mark = idleMark();
      const t0 = performance.now();
      const six = await renderSix(world, stems, after);
      const ms = took(t0);
      const idle = idleSince(mark);
      const load = { start, end: oneMinuteLoad() };
      allMissed(six.outcomes, names, `the render of seed ${seed}`);
      const starts = toolStarts(await eventsAfter(world, after));
      expect(starts.length, `the render of seed ${seed}: each of the six stems runs score-render in a process of its own that the hub's supervisor starts (process.starting in the tool's folder): ${show(starts.map((e) => e.data))}`).toBe(stems.length);
      expect(six.hubAnsweredWhileRendering, `the render of seed ${seed}: the hub answers a call on its socket while the six stems render, so no stem renders on the thread that answers (saw ${six.startsSeen} tool starts before the six replies)`).toBe(true);
      return { ms, idle, load };
    };
    const warm = await timed('warm-up');
    console.log(`${ID} warm-up: six stems in ${warm.ms.toFixed(0)} ms, idle ${String(warm.idle)}`);
    const r: Readings = { runs: [], loads: [], idle: [] };
    for (let k = 1; k <= RUNS; k++) {
      const run = await timed(`run-${k}`);
      r.runs.push(run.ms);
      r.loads.push(run.load);
      r.idle.push(run.idle);
    }
    await judged(ctx, 'a 60 s, six-stem score rendered through deep_job, the six at once, from the first call to the last reply, against 60 s', RENDER_LIMIT_MS, r);
// deadline: a warm-up and five renders of six 60 s stems, each bounded by the 60 s budget with room for a slow machine
  }, 600_000);

  it(`${ID} a cached stem costs nothing: the six stems asked again are cache hits that start no process and answer in under 600 ms together, judged on five runs after a warm-up`, async (ctx: TestContext) => {
    const { idleMark, idleSince } = await benchmark();
    const stems = score('cached');
    const names = stems.map((s) => s.name);
    const first = await renderSix(world, stems, await lastPos(world));
    allMissed(first.outcomes, names, 'the first render of seed cached');
    const made = first.outcomes.map(stemOf);
    const round = async (): Promise<Outcome[]> => Promise.all(stems.map((s) => deepJob(world, jobArgs(world, s))));
    const hitsOf = (outcomes: readonly Outcome[]): string[] => outcomes.flatMap((o, k) => (isDone(o) && cacheOf(o) === 'hit' && stemOf(o) === made[k] ? [] : [`${names[k]}: ${o.text.slice(0, 600)}`]));
    const after = await lastPos(world);
    const missed: string[] = [...hitsOf(await round())];
    const r: Readings = { runs: [], loads: [], idle: [] };
    const rounds: number[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = oneMinuteLoad();
      const mark = idleMark();
      const t0 = performance.now();
      let n = 0;
      let spent = 0;
      while (n < FEWEST_CACHED_ROUNDS || spent < SHORTEST_CACHED_RUN_MS) {
        missed.push(...hitsOf(await round()));
        n++;
        spent = took(t0);
      }
      r.idle.push(idleSince(mark));
      r.loads.push({ start, end: oneMinuteLoad() });
      r.runs.push(spent / n);
      rounds.push(n);
    }
    const events = await eventsAfter(world, after);
    expect(missed, `every cached call answers done, a cache hit, with the stem the first render made`).toEqual([]);
    expect(toolStarts(events).map((e) => e.data), `a cache hit runs no score-render process`).toEqual([]);
    expect(processStarts(events).map((e) => e.data), `a cache hit starts no process at all`).toEqual([]);
    console.log(`${ID} cached: ${rounds.join(', ')} rounds of six cache hits a run`);
    await judged(ctx, 'six cached stems asked at once through deep_job, per round, against 600 ms', CACHED_LIMIT_MS, r);
// deadline: one render of six 60 s stems, then five runs of cache hits of at least 300 ms each
  }, 240_000);
});
