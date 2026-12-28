import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC1, ANSWER_MS, REPO, STEP_NS, STEP_RATE, TIMEOUT, lateSteps, none, openLive, p99, play, playFailures, type Live, type Played,
} from './helpers.ts';

const RUNS = 5;
const P99_LIMIT = 1.05;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}
interface Pair { quiet: Played; asking: Played }
interface Readings { bench: Benchmark; machine: unknown; pairs: Pair[]; loads: { start: number; end: number }[]; idle: (number | null)[]; failures: string[] }

async function playPair(live: Live, label: string, failures: string[]): Promise<Pair> {
  const quiet = await play(live, false, label);
  const asking = await play(live, true, label);
  failures.push(...playFailures(quiet, live.fixture), ...playFailures(asking, live.fixture));
  return { quiet, asking };
}

async function measure(): Promise<Readings> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const live = await openLive();
  const failures: string[] = [];
  await playPair(live, 'warm-up', failures);
  const pairs: Pair[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    pairs.push(await playPair(live, `run ${k}`, failures));
    idle.push(bench.idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  return { bench, machine: bench.fingerprint(), pairs, loads, idle, failures };
}

let measured: Promise<Readings> | undefined;
const readings = (): Promise<Readings> => (measured ??= measure());

function judged(r: Readings, what: string, limit: number, runs: number[], detail: string): void {
  const v = r.bench.judgeLimit({ limit, runs, fingerprint: r.machine, loads: r.loads, idle: r.idle });
  const cores = r.idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');
  const told = `${what}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${limit}, cores idle over each ${cores}, 1-minute loads ${r.loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}${detail ? `\n  ${detail}` : ''}`;
  console.log(told);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
}

describe(`${AC1} with a fixture that answers after ${ANSWER_MS / 1000} s, a piece at ${STEP_RATE} Hz asking once a second plays through the hub's live.play on time, its p99 step time within 5% of the same piece with no requests, judged by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${AC1} every step of the asking piece is on time: each play's slowest step time stays within one step length (1/${STEP_RATE} s), so no step waits on an answer`, async () => {
    const r = await readings();
    none(r.failures, 'the plays of the asking piece and of the same piece with no requests');
    const late = r.pairs.flatMap((p) => lateSteps(p.asking));
    judged(r, 'the slowest step time of each asking play, in step lengths', 1, r.pairs.map((p) => Math.max(...p.asking.ns) / STEP_NS), late.join('\n  '));
  }, TIMEOUT);

  it(`${AC1} the asking piece's p99 step time stays within 5% of the same piece with no requests: each run's p99 over the quiet play's p99`, async () => {
    const r = await readings();
    none(r.failures, 'the plays of the asking piece and of the same piece with no requests');
    const shown = r.pairs.map((p, k) => `run ${k}: p99 ${(p99(p.asking.ns) / 1e6).toFixed(3)} ms asking, ${(p99(p.quiet.ns) / 1e6).toFixed(3)} ms with no requests`).join('\n  ');
    judged(r, 'the asking play\'s p99 step time over the quiet play\'s', P99_LIMIT, r.pairs.map((p) => p99(p.asking.ns) / p99(p.quiet.ns)), shown);
  }, TIMEOUT);
});
