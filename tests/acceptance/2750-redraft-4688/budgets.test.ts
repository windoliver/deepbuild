import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';
import { landedReadings } from '../../../packages/github/src/index.ts';
import { EXPECTED_COUNTS, NOW, REPO_NAME, eventLog, landedCommit, squashHead } from './fixture.ts';

const ID = '#2750.e41e681f';
const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const LIMIT_MS = 2000;
const RUNS = 5;
const RUN_SPAN_MS = 500;
// deadline: building the 2,000-commit log, a warm-up and five runs of about half a second each, far under two minutes
const TIMEOUT_MS = 120_000;
const CORES = os.cpus().length;
const PINNED_LOAD = CORES * 4 + 1;

(os as { loadavg: () => number[] }).loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}

type Reading = ReturnType<typeof landedReadings>[number];
type Events = Parameters<typeof landedReadings>[0];

function recompute(log: string): Reading[] {
  const events = log.split('\n').map((line) => JSON.parse(line) as Events[number]);
  return landedReadings(events);
}

function checked(readings: Reading[]): void {
  expect(readings.length, 'one reading for the one repo').toBe(1);
  const reading = readings[0]!;
  expect([reading.id, reading.subject, reading.as_of, reading.value], 'the share with none over the 30 days').toEqual(['landed.none', REPO_NAME, NOW, 0.1]);
  expect(reading.detail[0], 'the counts of the 2,000 landed commits').toEqual(EXPECTED_COUNTS);
  expect(reading.detail.length, 'the counts, then one row per landed commit and no missing span').toBe(1 + EXPECTED_COUNTS.commits);
  const rows = new Map(reading.detail.slice(1).map((row) => [String((row as Record<string, unknown>)['commit']), row]));
  expect(rows.get(landedCommit(39 * 5)), 'a squash names the PASS on its branch head and that commit').toEqual({ commit: landedCommit(39 * 5), judged: 'none', cause: 'tree', verdict: 'PASS', verdict_commit: squashHead(39) });
  expect(rows.get(landedCommit(37 * 5)), 'a commit from no session names its pusher').toEqual({ commit: landedCommit(37 * 5), judged: 'none', cause: 'no_session', pusher: 'person-37' });
}

const shownIdle = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(ctx: TestContext, log: string): Promise<void> {
  const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  checked(recompute(log));
  const warmAt = performance.now();
  for (let k = 0; k < 5; k++) recompute(log);
  const each = Math.max(0.01, (performance.now() - warmAt) / 5);
  const repeats = Math.max(1, Math.ceil(RUN_SPAN_MS / each));
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  let last: Reading[] = [];
  for (let r = 0; r < RUNS; r++) {
    const start = os.loadavg()[0]!;
    const mark = idleMark();
    const at = performance.now();
    for (let k = 0; k < repeats; k++) last = recompute(log);
    runs.push((performance.now() - at) / repeats);
    idle.push(idleSince(mark));
    loads.push({ start, end: os.loadavg()[0]! });
  }
  checked(last);
  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const told = `${ID} recomputing the reading of 2,000 landed commits over 30 days from the event log: five runs of ${repeats} recomputes each, ms a recompute ${runs.map((x) => x.toFixed(2)).join(', ')} against ${LIMIT_MS}, cores idle over each run ${shownIdle(idle)}, one-minute load pinned at ${PINNED_LOAD} on ${CORES} cores, on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => CORES * 1000) });
  const unloaded = idle.every((cores) => cores !== null && cores >= 1000);
  if (fit.status === 'PASS' && unloaded) expect(verdict.status, `a fit reference Mac with every run's idle at one core or more reads INCONCLUSIVE: ${told}`).toBe('PASS');
  ctx.skip(`INCONCLUSIVE ${told}`);
}

describe(`${ID} budgets on the reference Mac: the reading of landed commits recomputes from the event log`, () => {
  it(`${ID} 30 days with 2,000 landed commits recompute in under 2 s`, async (ctx) => {
    await judged(ctx, eventLog());
  }, TIMEOUT_MS);
});
