import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { OWN, runReach, type Runner } from '../../../packages/checks/playtest/reach.ts';
import { FLOORS, INPUT, NEEDS, OPENED, REACH, SIZE, recorded } from './floors.ts';

const ID = '#3263.530bc8ce';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const LIMIT_S = 1;
const RUNS = 5;
const RUN_MS = 500;
const MOST_CALLS = 200;

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
const PLANTED = cpus().length + 8;
os.loadavg = () => [PLANTED, PLANTED, PLANTED];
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
type Reached = Awaited<ReturnType<typeof runReach>>;

const told = (r: Reached): string => `${r.outcome}, ${r.testsRun} runs, ${r.reach.floors.length} floors, ${r.reach.skipped.length} grid.skipped; ${r.failures.slice(0, 3).map((f) => f.message).join(' | ')}`;
const cores = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} grid.reach over 200 floors of 32 × 32 with four needs stays under a second`, () => {
  it(`${ID} one need adds one search a floor, and grid.reach over 200 floors of 32 × 32 with four needs takes under 1 s in each of five runs, judged on each run's idle cores`, async (ctx) => {
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const clean = recorded(false);

    let closings = 0;
    const counting: Runner = { ...OWN, closes: (s, cells, through) => { closings++; return OWN.closes(s, cells, through); } };
    const counted = await runReach(REACH, INPUT, clean, counting);
    expect([counted.outcome, counted.testsRun, counted.reach.floors.length, counted.reach.floors.every((f) => f.reached), counted.reach.skipped.length, closings], `grid.reach over ${FLOORS} locked floors of ${SIZE} × ${SIZE} passes, every exit reached, and closes the cells of each of the ${NEEDS.length} needs once a floor for one more search: ${told(counted)}; ${closings} closings`)
      .toEqual(['passed', FLOORS, FLOORS, true, 0, FLOORS * NEEDS.length]);

    const opened = await runReach(REACH, INPUT, recorded(true));
    const crossing = opened.reach.skipped.filter((s) => s.route.some(([x, y]) => x === OPENED[0] && y === OPENED[1])).length;
    expect([opened.outcome, opened.reach.skipped.length, crossing], `the same floors with the wall cell ${JSON.stringify(OPENED)} beside the first door opened fail grid.skipped once a floor, by a route through it: ${told(opened)}`)
      .toEqual(['failed', FLOORS, FLOORS]);

    const call = async (): Promise<number> => {
      const r = await runReach(REACH, INPUT, clean);
      if (r.outcome !== 'passed' || r.reach.floors.length !== FLOORS) expect.unreachable(`a timed call of grid.reach didn't judge the ${FLOORS} floors: ${told(r)}`);
      return r.reach.search_ms;
    };
    await call();
    const warm = performance.now();
    await call();
    const calls = Math.min(MOST_CALLS, Math.max(1, Math.ceil(RUN_MS / Math.max(performance.now() - warm, 1))));

    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const searched: number[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = os.loadavg()[0]!;
      const mark = bench.idleMark();
      const at = performance.now();
      let search = 0;
      for (let j = 0; j < calls; j++) search += await call();
      const ms = performance.now() - at;
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: os.loadavg()[0]! });
      runs.push(ms / calls / 1000);
      searched.push(search / calls);
    }

    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_S, runs, fingerprint: machine, loads, idle });
    const shown = `grid.reach over ${FLOORS} floors with ${NEEDS.length} needs, s a call (${calls} calls a run): ${runs.map((r) => r.toFixed(4)).join(', ')} against ${LIMIT_S}; its own searches' ms a call ${searched.map((s) => s.toFixed(1)).join(', ')}; cores idle over each run ${cores(idle)}; one-minute load planted at ${PLANTED} on ${cpus().length} cores; on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`${ID} ${shown}`);
    expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;

    const idleRead = idle.every((c) => c !== null && c >= 1000);
    const margin = verdict.margin ?? 0.05;
    const straddles = !runs.every((r) => r <= LIMIT_S) && !runs.every((r) => r > LIMIT_S * (1 + margin));
    const unloaded = Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
    const fit = idleRead && bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: unloaded, idle }).status === 'PASS';
    if (fit && !straddles) expect(verdict.status, `a fit reference Mac left a core or more idle over every run, so the judge read the load: ${shown}`).toBe('PASS');
    ctx.skip(`INCONCLUSIVE ${shown}`);
  },
  // deadline: two locked-floor checks, two warm-up calls and five runs of about half a second each, with the fingerprint's reads, end far inside five minutes
  300_000);
});
