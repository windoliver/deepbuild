import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ASKERS, ID, LIMIT_MS, QUERIES, REPO, STEP_K, TEST_TIMEOUT, askedRunGaps, askersOf, deepShow, dropBinaries, runLevel } from './helpers.ts';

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

afterAll(dropBinaries);

describe(`${ID} two concurrent logic items' synchronous queries in step k finish within their budget, judged on each run's idle cores`, () => {
  it(`${ID} two items issuing ${QUERIES} synchronous queries each in step k on a 2,000-shape level finish within ${LIMIT_MS} ms total`, (ctx) => {
    const machine = bench.fingerprint();
    const fit = bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => 1000) });
    if (fit.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: the budget is judged on a reference Mac only: ${fit.reason ?? fit.status}`);
    const bin = deepShow('release');
    const programs = askersOf(QUERIES);
    const reading = (what: string): number => {
      const run = runLevel(bin, programs, what);
      const gaps = askedRunGaps(run, what);
      expect(gaps, gaps.join('\n')).toEqual([]);
      return ASKERS.reduce((ns, id) => ns + (run.steps[STEP_K]?.queryNs[id] ?? 0), 0) / 1e6;
    };
    reading('the warm-up run');
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = os.loadavg()[0] ?? Number.NaN;
      const mark = bench.idleMark();
      runs.push(reading(`run ${k + 1}`));
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: os.loadavg()[0] ?? Number.NaN });
    }
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const spare = idle.every((c) => c !== null && c >= 1000);
    const told = `step ${STEP_K}'s query_ns of both items, five runs ${runs.map((x) => x.toFixed(4)).join(', ')} ms against ${LIMIT_MS} ms; cores idle over each ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} (planted above the ${CORES} cores): ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;
    if (spare) expect(verdict.reason ?? '', `on a reference Mac with a core or more idle over every run, the judge decides on idle and never reads the load: ${told}`).not.toMatch(/^a reading, not a budget result/);
    return ctx.skip(`INCONCLUSIVE: ${told}`);
  }, TEST_TIMEOUT);
});
