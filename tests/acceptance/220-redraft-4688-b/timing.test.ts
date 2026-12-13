import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { expect, it, type TestContext } from 'vitest';
import { ANOTHER, CRITERION, FORTY_GLYPHS, REPO, typesetInFreshTool, type ToolRun } from './tool.ts';

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const CORES = os.cpus().length;
const PINNED_LOAD = CORES + 8;
Object.defineProperty(os, 'loadavg', { value: (): number[] => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD], writable: true, configurable: true });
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
const IDLE_FLOOR_MS = 100;
const WARM_LIMIT_MS = 50;
const COLD_LIMIT_MS = 1000;

interface Reading { coldMs: number; warmMs: number; idle: number | null; load: Load }

const pause = (ms: number): Promise<void> => new Promise((done) => {
  // deadline: holds a run open to the judge's 100 ms floor for reading idle cores, never longer
  setTimeout(done, ms);
});

function checkedRun(run: ToolRun): void {
  expect(run.status, run.told).toBe(0);
  expect(run.answers.map((a) => a.source), run.told).toEqual([FORTY_GLYPHS, ANOTHER, FORTY_GLYPHS]);
  for (const answer of [run.answers[0], run.answers[2]]) {
    expect(answer?.probe['issues'], `the probe raises no issue: ${JSON.stringify(answer?.probe)}`).toEqual([]);
    expect(answer?.probe['glyphs'], `the formula is the 40-glyph one: ${FORTY_GLYPHS}`).toBe(40);
  }
}

async function oneRun(): Promise<Reading> {
  const mark = bench.idleMark();
  const loadStart = os.loadavg()[0] ?? Number.NaN;
  const run = await typesetInFreshTool([FORTY_GLYPHS, ANOTHER, FORTY_GLYPHS]);
  const short = IDLE_FLOOR_MS - (performance.now() - mark.at);
  if (short > 0) await pause(short + 5);
  const idle = bench.idleSince(mark);
  const loadEnd = os.loadavg()[0] ?? Number.NaN;
  checkedRun(run);
  const [cold, , warm] = run.answers;
  return {
    coldMs: (cold?.at ?? Number.NaN) - run.started,
    warmMs: (warm?.at ?? Number.NaN) - (warm?.sent ?? Number.NaN),
    idle,
    load: { start: loadStart, end: loadEnd },
  };
}

async function fiveRunsAfterWarmUp(): Promise<Reading[]> {
  await oneRun();
  const readings: Reading[] = [];
  for (let k = 0; k < RUNS; k++) readings.push(await oneRun());
  return readings;
}

function judged(ctx: TestContext, what: string, limit: number, runs: number[], readings: Reading[]): void {
  const machine = bench.fingerprint();
  const idle = readings.map((r) => r.idle);
  const loads = readings.map((r) => r.load);
  const verdict = bench.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const fit = bench.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000) }).status === 'PASS';
  const spare = idle.every((cores) => cores !== null && cores >= 1000);
  const told = `${what}: five runs ${runs.map((ms) => ms.toFixed(2)).join(', ')} ms against ${limit} ms; cores idle over each ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} (planted above the ${CORES} cores); a fit reference Mac: ${fit}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  if (fit && spare) expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the budget is judged and holds: ${told}`).toBe('PASS');
  ctx.skip(`INCONCLUSIVE: ${told}`);
}

it(
  `${CRITERION} on the reference Mac a 40-glyph formula typesets in under 50 ms warm, in a tool process that has already typeset one`,
  async (ctx) => {
    const readings = await fiveRunsAfterWarmUp();
    judged(ctx, 'warm typeset of the 40-glyph formula', WARM_LIMIT_MS, readings.map((r) => r.warmMs), readings);
  },
  // deadline: six fresh tool processes of three formulas each take seconds; a hung tool fails the test instead of holding the lane
  180_000,
);

it(
  `${CRITERION} on the reference Mac a 40-glyph formula typesets in under 1 s cold, a fresh tool process's first, its load included`,
  async (ctx) => {
    const readings = await fiveRunsAfterWarmUp();
    judged(ctx, 'cold typeset of the 40-glyph formula', COLD_LIMIT_MS, readings.map((r) => r.coldMs), readings);
  },
  // deadline: six fresh tool processes of three formulas each take seconds; a hung tool fails the test instead of holding the lane
  180_000,
);
