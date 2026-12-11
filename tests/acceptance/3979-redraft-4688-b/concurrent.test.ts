import { rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { BUILD, ITEMS, QUERIES, REPO, SHAPES, STEP_K, WORLD, buildShow, evidenceStore, levelScene, runLevel, scenario, seekerProgram, written, type Step } from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const CORES = os.cpus().length;
const PINNED = CORES + 8;
Object.defineProperty(os, 'loadavg', { value: (): number[] => [PINNED, PINNED, PINNED], writable: true, configurable: true });
syncBuiltinESMExports();

interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
}

const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const RUNS = 5;
const LIMIT_MS = 1.0;
const WORLD_HANDLE = 0;
const evidence = evidenceStore();
let show = { bin: '', error: 'not built' };

beforeAll(
  () => {
    show = buildShow(evidence);
  },
  // deadline: a cold release build of deep-show; a hung cargo fails the file instead of holding the lane
  2_700_000,
);
afterAll(() => rmSync(evidence, { recursive: true, force: true }));

function built(): string {
  expect(show.error, `it builds: cargo ${BUILD.join(' ')}`).toBe('');
  return show.bin;
}

const twoSeekers = (queries: number): Record<string, Buffer> => Object.fromEntries(ITEMS.map((id) => [id, seekerProgram(queries, WORLD_HANDLE)]));

function level(seekers: Record<string, Buffer>, what: string): Step[] {
  return runLevel(built(), scenario(evidence, levelScene(evidence, seekers)), what);
}

function totalQueryMs(steps: Step[], what: string): number {
  const atK = steps[STEP_K]!;
  for (const id of ITEMS) {
    expect(written(atK, id, 'calls', what), `${what}: ${id} made ${QUERIES} calls in step ${STEP_K}`).toBe(QUERIES);
    expect(atK.query_ns[id], `${what}: ${id}'s step ${STEP_K} record times its calls: ${JSON.stringify(atK.query_ns)}`).toBeGreaterThan(0);
  }
  return ITEMS.reduce((sum, id) => sum + (atK.query_ns[id] ?? 0), 0) / 1e6;
}

describe('#3979 two logic items each issuing 500 physics.query_sync@1 calls in one step on a 2,000-shape level', () => {
  it(
    '#3979.3b1d1d7a two concurrent logic items issuing 500 synchronous queries each in step k change 0 physics state bits',
    () => {
      const asking = level(twoSeekers(QUERIES), 'two seekers asking 500 each');
      const quiet = level(twoSeekers(0), 'two seekers asking nothing');
      const alone = level({ [ITEMS[0]]: seekerProgram(QUERIES, WORLD_HANDLE) }, 'one seeker asking 500 alone');
      const atK = asking[STEP_K]!;
      for (const id of ITEMS) expect(written(atK, id, 'calls', 'two seekers'), `${id} made ${QUERIES} calls in step ${STEP_K}`).toBe(QUERIES);
      const [a, b] = ITEMS.map((id) => written(atK, id, 'hits', 'two seekers'));
      expect(a, `the ${QUERIES} queries over ${SHAPES} shapes find hits`).toBeGreaterThan(QUERIES / 2);
      expect(b, 'both seekers find as many hits on the one frozen state').toBe(a);
      const digests = ITEMS.map((id) => written(atK, id, 'digest', 'two seekers'));
      expect(digests[1], 'both seekers read the same bytes from the one frozen state').toBe(digests[0]);
      expect(digests[0], 'a seeker beside another reads what it reads alone').toBe(written(alone[STEP_K]!, ITEMS[0], 'digest', 'one seeker alone'));
      for (let k = 0; k <= STEP_K; k++) {
        expect(asking[k]!.world_hashes[WORLD], `step ${k}'s record names the world's hash`).toBeDefined();
        expect(asking[k]!.world_hashes, `step ${k}: the world after 1,000 queries holds the bits it holds with none asked`).toEqual(quiet[k]!.world_hashes);
        expect(alone[k]!.world_hashes, `step ${k}: the world after one seeker's queries holds the bits it holds with none asked`).toEqual(quiet[k]!.world_hashes);
      }
    },
    // deadline: three deep-show runs of 31 steps on a 2,000-shape level, each bounded by its own spawn deadline
    1_800_000,
  );

  it(
    '#3979.3b1d1d7a two concurrent logic items issuing 500 synchronous queries each in step k finish within 1.0 ms total on a 2,000-shape level',
    (ctx: TestContext) => {
      const seekers = twoSeekers(QUERIES);
      totalQueryMs(level(seekers, 'warm-up'), 'warm-up');
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let r = 0; r < RUNS; r++) {
        const start = os.loadavg()[0] ?? Number.NaN;
        const mark = bench.idleMark();
        runs.push(totalQueryMs(level(seekers, `run ${r + 1}`), `run ${r + 1}`));
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0] ?? Number.NaN });
      }
      const machine = bench.fingerprint();
      const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      const fit = bench.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000) }).status === 'PASS';
      const spare = idle.every((c) => c !== null && c >= 1000);
      const told = `ms both seekers' ${QUERIES} calls took in step ${STEP_K}, summed: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${LIMIT_MS}; cores idle over each ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} (planted above the ${CORES} cores); a fit reference Mac: ${fit}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
      console.log(told);
      expect(verdict.status, told).not.toBe('FAIL');
      if (verdict.status === 'PASS') return;
      if (fit && spare) expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the judge decides on idle and never reads the load: ${told}`).toBe('PASS');
      ctx.skip(`INCONCLUSIVE: ${told}`);
    },
    // deadline: a warm-up and five deep-show runs, each bounded by its own spawn deadline
    3_600_000,
  );
});
