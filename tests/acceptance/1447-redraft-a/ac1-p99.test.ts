import { loadavg } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AC1, ASK_EVERY, MODEL, REPO, TIMEOUT, buildLogicWhereTheHubLooks, lanternPiece, openLive, p99, play, show, untilNoCallOpen, type Live, type Played,
} from './helpers.ts';

const STEPS = 600;
const PAIRS = 5;
const LIMIT = 1.05;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

let logicBuild = '';
beforeAll(() => { logicBuild = buildLogicWhereTheHubLooks(); }, TIMEOUT);

function playedWhole(p: Played, asks: number, what: string): number[] {
  expect(p.reply.status, `${what}: live.play ends done: ${show(p.reply)}`).toBe('done');
  expect(p.steps.map((s) => s.step), `${what}: live.play lists steps 0 … ${STEPS - 1}`).toEqual(Array.from({ length: STEPS }, (_, k) => k));
  expect(p.asks.length, `${what}: the play lists ${asks} asks`).toBe(asks);
  const ns = p.steps.map((s) => s.ns);
  expect(ns.every((x) => Number.isFinite(x) && x > 0), `${what}: every step has its step time in ns: ${show(p.steps.slice(0, 20))}`).toBe(true);
  return ns;
}

async function p99Ratio(live: Live, run: number): Promise<{ ratio: number; quiet: number; asking: number }> {
  await untilNoCallOpen(live.fixture);
  const quiet = p99(playedWhole(await play(live, lanternPiece(run, false), STEPS), 0, `the piece with no requests, run ${run}`));
  const asking = p99(playedWhole(await play(live, lanternPiece(run, true), STEPS), STEPS / ASK_EVERY, `the piece asking every ${ASK_EVERY} steps, run ${run}`));
  return { ratio: asking / quiet, quiet, asking };
}

describe(`${AC1} with a fixture that answers after 2 s, a 60 Hz piece's p99 step time stays within 5% of the same piece with no requests, judged by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${AC1} over ${STEPS} steps of live.play with ${MODEL} answering after 2 s, the p99 step time of the piece asking every ${ASK_EVERY} steps over the same piece's with no requests stays within ${LIMIT} in five pairs after a warm-up`, async () => {
    expect(logicBuild, 'deep-logic builds under the checkout\'s target/, where the hub finds it').toBe('');
    const live = await openLive();
    const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    await p99Ratio(live, 100);
    const runs: number[] = [];
    const shown: string[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < PAIRS; k++) {
      const start = loadavg()[0]!;
      const mark = idleMark();
      const r = await p99Ratio(live, 101 + k);
      idle.push(idleSince(mark));
      loads.push({ start, end: loadavg()[0]! });
      runs.push(r.ratio);
      shown.push(`${(r.asking / 1e3).toFixed(1)}/${(r.quiet / 1e3).toFixed(1)} µs = ${r.ratio.toFixed(3)}`);
    }
    const v = judgeLimit({ limit: LIMIT, runs, fingerprint: fingerprint(), loads, idle });
    const told = `p99 step time asking over with no requests, five pairs: ${shown.join(', ')} against ${LIMIT}; cores idle over each ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(told);
    expect(v.status, told).not.toBe('FAIL');
    if (v.status !== 'PASS') throw Error(`${v.status}: ${told}; this is not a pass`);
  }, TIMEOUT);
});
