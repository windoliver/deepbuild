import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  bake, budgetTask, buildAll, canvasJudge, cleanUp, fitReferenceMac, maze, Pool, readings, runner, show, bench,
  CORES, PINNED_LOAD, SEED, SPAN_S,
  type Binaries, type Measured, type Obj, type Verdict,
} from './helpers.ts';

const MAZE_ID = '#184.0bdc1a84';
const RATE_ID = '#184.694b8a04';
const MAZE_RUNS = 20;
const MAZE_LIMIT_S = 300;
const MAZE_SHARE = 4;
const MAZE_RUNS_A_READING = MAZE_RUNS / MAZE_SHARE;
const MAZE_READING_LIMIT_S = MAZE_LIMIT_S / MAZE_SHARE;
const FLOOR_X = 50;
const RATE_RUNS = 20;
const RATE_RUNS_A_READING = 4;
const RATE_REPLICAS = 4;

let blocked = '';
let offMac = '';
let bins: Binaries | null = null;
let fingerprint: Obj = {};

beforeAll(async () => {
  if (process.platform !== 'darwin') {
    offMac = `the replica's play mode runs on macOS only, and this is ${process.platform}`;
    return;
  }
  try {
    bins = await buildAll();
    fingerprint = bench.fingerprint();
  } catch (error) {
    const message = (error as Error).message;
    blocked = message.startsWith('BLOCKED') ? message : `BLOCKED: ${message}`;
  }
// deadline: the planted, clean and deep-logic release builds, each bounded by BUILD_MS
}, 1_200_000);

afterAll(() => cleanUp());

async function withPool<T>(bin: string, n: number, use: (pool: Pool) => Promise<T>): Promise<T> {
  const pool = await Pool.open(bin, n);
  try {
    return await use(pool);
  } finally {
    pool.close();
  }
}

interface Judged { name: string; verdict: Verdict; measured: Measured; want: 'PASS' | 'FAIL' }
type Skip = (note: string) => void;

function settle(skip: Skip, judged: Judged[]): void {
  const open: string[] = [];
  for (const { name, verdict, measured, want } of judged) {
    const said = `${name}: ${verdict.status} on readings ${show(measured.runs)}, idle ${show(measured.idle)} thousandths of a core, load pinned at ${PINNED_LOAD} over ${CORES} cores; ${verdict.reason ?? ''}`;
    console.log(`reading: ${said}`);
    if (verdict.status === want) continue;
    if (verdict.status === 'INCONCLUSIVE') {
      const machine = fitReferenceMac(fingerprint, measured);
      if (!machine.fit) {
        open.push(`${name}: ${machine.why}; ${said}`);
        continue;
      }
      expect(verdict.status, `on a fit reference Mac with every run's idle at one core or more, INCONCLUSIVE means the judge read the load: ${said}`).toBe(want);
    }
    expect(verdict.status, said).toBe(want);
  }
  if (open.length) skip(`INCONCLUSIVE: ${open.join(' | ')}`);
}

it(`${MAZE_ID} the clean maze's 40 runs of 120 s and their replays in under 5 minutes on two optimized replicas, judged as a quarter of them in under 75 s; a piece played without the plug-in gains no work per frame; the budget window's record`, async (ctx) => {
  if (offMac) return ctx.skip(`INCONCLUSIVE: ${offMac}`);
  if (blocked || !bins) throw Error(blocked || 'BLOCKED: no binaries');
  const m = maze();
  const gaps: string[] = [];

  const task = budgetTask('playtest-maze');
  const targets = (task?.['targets'] ?? {}) as Obj;
  if (!task) gaps.push('benchmarks/budgets.json has no task playtest-maze for the budget window to measure');
  else {
    if (targets['maze_40_runs_s'] !== MAZE_LIMIT_S) gaps.push(`playtest-maze holds maze_40_runs_s to ${show(targets['maze_40_runs_s'])}, not ${MAZE_LIMIT_S}`);
    if (targets['idle_work'] !== 0) gaps.push(`playtest-maze holds idle_work to ${show(targets['idle_work'])}, not 0`);
    const criteria = task['criteria'];
    if (!(Array.isArray(criteria) && criteria.includes(MAZE_ID))) gaps.push(`playtest-maze's criteria don't name ${MAZE_ID}: ${show(criteria)}`);
  }

  const lone = await Pool.open(bins.drive, 1);
  try {
    const bare = await lone.play({ call: 'play', piece: m.piece, assets: m.assets, seed: SEED, span: SPAN_S, values: [], frames: [] });
    const fuel = bare.fuel?.['maze'] ?? [];
    const own = bake(bins.logic, m, bare.steps);
    if (!fuel.length) gaps.push(`the maze played with no bot reports no fuel for its item: ${show(bare.fuel)}`);
    if (fuel.length !== own.length) gaps.push(`the play reports fuel for ${fuel.length} steps and the logic module's own bake for ${own.length}`);
    const differ = fuel.flatMap((f, k) => (f !== own[k] ? [k] : []));
    if (differ.length) gaps.push(`idle_work ${differ.length}: the maze played with no bot spends other fuel than the logic module's own bake at steps ${show(differ.slice(0, 10))}, first ${fuel[differ[0]!]} against ${own[differ[0]!]}`);
  } finally {
    lone.close();
  }
  expect(gaps, 'the record the budget window measures, and no work added to a piece played without the plug-in').toEqual([]);

  const input = {
    piece: 'maze@1', bots: [m.route, m.policy], runs: MAZE_RUNS_A_READING, seed: SEED, span: SPAN_S,
    stuck: { measure: 'maze.pos', by: 1, within: 10 }, goals: [{ name: 'won', when: 'maze.won' }],
  };
  const measured = await withPool(bins.drive, 2, (pool) => {
    const play = (_piece: string, run: Obj) => pool.play({ call: 'play', piece: m.piece, assets: m.assets, ...run });
    return readings(async () => {
      const at = performance.now();
      const r = await runner.runPlaytest(input, play);
      const seconds = (performance.now() - at) / 1000;
      expect(r.outcome, `the clean maze's playtest passes in every reading: ${show(r.failures.slice(0, 3))}`).toBe('passed');
      expect(r.testsRun, 'each reading counts its runs, each played and replayed').toBe(2 * MAZE_RUNS_A_READING);
      return seconds;
    });
  });
  const verdict = bench.judgeLimit({ limit: MAZE_READING_LIMIT_S, runs: measured.runs, fingerprint, loads: measured.loads, idle: measured.idle });
  settle((note) => ctx.skip(note), [{ name: `${2 * MAZE_RUNS_A_READING} maze runs of ${SPAN_S} s and their replays on two replicas, within ${MAZE_READING_LIMIT_S} s`, verdict, measured, want: 'PASS' }]);
// deadline: a warm-up and five readings of the maze's runs, each play bounded by PLAY_MS
}, 1_080_000);

it(`${RATE_ID} seeded runs of the 2-minute fixture piece at 50 times real time or faster on 4 optimized replicas, each track replaying to the same full-state hashes; a planted replica that renders frames it doesn't keep falls under 50 times and fails, naming the run`, async (ctx) => {
  if (offMac) return ctx.skip(`INCONCLUSIVE: ${offMac}`);
  if (blocked || !bins) throw Error(blocked || 'BLOCKED: no binaries');
  const m = maze();

  const task = budgetTask('playtest-throughput');
  const gaps: string[] = [];
  if (!task) gaps.push('benchmarks/budgets.json has no task playtest-throughput for the budget window to measure');
  else {
    const targets = (task['targets'] ?? {}) as Obj;
    if (targets['fixture_realtime_x'] !== FLOOR_X) gaps.push(`playtest-throughput holds fixture_realtime_x to ${show(targets['fixture_realtime_x'])}, not ${FLOOR_X}`);
    const criteria = task['criteria'];
    if (!(Array.isArray(criteria) && criteria.includes(RATE_ID))) gaps.push(`playtest-throughput's criteria don't name ${RATE_ID}: ${show(criteria)}`);
  }
  if (!canvasJudge.FLOORS.has('fixture_realtime_x')) gaps.push('the budget judge does not hold fixture_realtime_x as a floor, at or above its limit');
  expect(gaps, `the record the budget window measures: ${RATE_RUNS} runs on ${RATE_REPLICAS} replicas held to ${FLOOR_X}×`).toEqual([]);

  const rate = (bin: string, broken: string[]): Promise<Measured> => withPool(bin, RATE_REPLICAS, (pool) =>
    readings(async () => {
      const at = performance.now();
      await Promise.all(Array.from({ length: RATE_RUNS_A_READING }, async (_, i) => {
        const seed = runner.runSeed(SEED, i);
        const line = { call: 'play', piece: m.piece, assets: m.assets, seed, span: SPAN_S };
        const run = await pool.play({ ...line, bot: m.policy, values: [], frames: [0] });
        const again = await pool.play({ ...line, track: run.entries, values: [], frames: [] });
        const first = JSON.stringify(run.checkpoints ?? []), second = JSON.stringify(again.checkpoints ?? []);
        if (!run.checkpoints?.length || again.final !== run.final || first !== second) {
          broken.push(`run ${i} (seed ${seed}): its track replays to final ${again.final} and checkpoints ${second.slice(0, 300)}, played ${run.final} and ${first.slice(0, 300)}`);
        }
      }));
      return (RATE_RUNS_A_READING * SPAN_S) / ((performance.now() - at) / 1000);
    }));

  const cleanBroken: string[] = [];
  const clean = await rate(bins.drive, cleanBroken);
  expect(cleanBroken, 'every run of the optimized replica replays without its bot to the same full-state hashes').toEqual([]);
  const cleanVerdict = canvasJudge.judgeFloor({ limit: FLOOR_X, runs: clean.runs, fingerprint, loads: clean.loads, idle: clean.idle });
  settle((note) => ctx.skip(note), [{ name: `the optimized replica's ${RATE_RUNS_A_READING} runs and replays a reading as a multiple of real time, at or above ${FLOOR_X}`, verdict: cleanVerdict, measured: clean, want: 'PASS' }]);

  const plantedBroken: string[] = [];
  const planted = await rate(bins.unkept, plantedBroken);
  const plantedVerdict = canvasJudge.judgeFloor({ limit: FLOOR_X, runs: planted.runs, fingerprint, loads: planted.loads, idle: planted.idle });
  settle((note) => ctx.skip(note), [{ name: `the planted replica, rendering every frame it doesn't keep, under ${FLOOR_X}`, verdict: plantedVerdict, measured: planted, want: 'FAIL' }]);
  expect(planted.runs.every((x) => x < FLOOR_X), `each planted reading falls under ${FLOOR_X}×: ${show(planted.runs)}`).toBe(true);
  expect(plantedVerdict.reason ?? '', 'the failure names the runs that fell under the floor').toMatch(/\brun [1-5]\b|\ball five runs\b/);
// deadline: two warm-ups and ten readings of the rate batches, each play bounded by PLAY_MS
}, 1_080_000);
