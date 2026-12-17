import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from '../../1446/jobs/helpers.ts';
import { AC, HOLD_MS, TIMEOUT, WAVE_STEPS, calmPiece, holdAnswers, none, openLive, play, playedFailures, wavePiece, type Json, type Live } from './helpers.ts';

const RUNS = 5;
const WITHIN = 1.05;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

function p99(r: Json): number {
  const ns = (r.steps as Json[]).map((s) => Number(s.ns)).sort((a, b) => a - b);
  return ns[Math.ceil(0.99 * ns.length) - 1]!;
}

async function p99Ratio(l: Live, run: number, calm: Json): Promise<number> {
  const asking = await play(l, wavePiece(run), WAVE_STEPS);
  none(playedFailures(asking, WAVE_STEPS, `the asking play ${run}`), `the asking play ${run}`);
  const quiet = await play(l, calm, WAVE_STEPS);
  none(playedFailures(quiet, WAVE_STEPS, `the play ${run} with no requests`), `the play ${run} with no requests`);
  return p99(asking) / p99(quiet);
}

describe(`${AC[1]} a 60 Hz piece asking of a fixture that answers after 2 s keeps its p99 step time within 5% of the same piece with no requests, judged by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${AC[1]} over five pairs of 600-step plays after a warm-up pair, each pair's p99 step time asking over its p99 with no requests stays within 1.05`, async () => {
    const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const l = await openLive();
    holdAnswers(l, HOLD_MS);
    const calm = calmPiece();
    await p99Ratio(l, RUNS + 1, calm);
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = loadavg()[0]!;
      const mark = idleMark();
      runs.push(await p99Ratio(l, k + 1, calm));
      idle.push(idleSince(mark));
      loads.push({ start, end: loadavg()[0]! });
    }
    const v = judgeLimit({ limit: WITHIN, runs, fingerprint: fingerprint(), loads, idle });
    const told = `p99 step time asking over p99 with no requests, five pairs: ${runs.map((x) => x.toFixed(3)).join(', ')} against ${WITHIN}, cores idle ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, 1-minute loads ${loads.map((x) => `${x.start.toFixed(1)}–${x.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(told);
    expect(v.status, told).not.toBe('FAIL');
    if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
  }, TIMEOUT);
});
