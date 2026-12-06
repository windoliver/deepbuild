import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUILD_MS, HAND_DOC, ID, MATH_DOC, REPO, RUN_MS, evalCall, mathDocument, presentedClean, runShow, scenario, showCall, useBuild, useTemp,
  writtenByHand, type JsonObject,
} from './helpers.ts';

const bin = useBuild('release');
const temp = useTemp();
const RUNS = 5;
const FRAMES = 120;
const EQUAL_RATIO = 1.05;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

function frameMsSums(show: string, hand: JsonObject, mathFirst: boolean): { math: number; hand: number } {
  const order = mathFirst ? [MATH_DOC, HAND_DOC] : [HAND_DOC, MATH_DOC];
  const times = Array.from({ length: FRAMES }, (_, k) => (5 * (k + 0.5)) / FRAMES);
  const calls = [showCall(MATH_DOC, mathDocument()), showCall(HAND_DOC, hand), ...times.flatMap((t) => order.map((d) => evalCall(d, t)))];
  const replies = runShow(show, scenario(temp(), calls));
  presentedClean(replies[0]!, 'the math@1 document');
  presentedClean(replies[1]!, 'its expansion written by hand');
  const sums = { math: 0, hand: 0 };
  replies.slice(2).forEach((r, k) => {
    const ms = r['frame_ms'];
    expect([r['outcome'], typeof ms === 'number' && Number.isFinite(ms)], `eval ${k} reports its frame time: ${JSON.stringify(r).slice(0, 600)}`).toEqual(['evaluated', true]);
    sums[order[k % 2] === MATH_DOC ? 'math' : 'hand'] += ms as number;
  });
  return sums;
}

describe(`${ID} a math@1 document's frame time on the reference Mac`, () => {
  it(`${ID} a math@1 document's frame time equals, under the frame-budget rule, that of its expansion written by hand`, async () => {
    const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const show = bin();
    const doc = mathDocument();
    const [presented] = runShow(show, scenario(temp(), [showCall(MATH_DOC, doc)]));
    presentedClean(presented!, 'the math@1 document');
    const { document: hand } = writtenByHand(doc, presented!);
    frameMsSums(show, hand, true);
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = loadavg()[0]!;
      const mark = idleMark();
      const s = frameMsSums(show, hand, k % 2 === 0);
      idle.push(idleSince(mark));
      loads.push({ start, end: loadavg()[0]! });
      expect(s.hand, `the hand-written expansion's ${FRAMES} frames take time`).toBeGreaterThan(0);
      runs.push(s.math / s.hand);
    }
    const v = judgeLimit({ limit: EQUAL_RATIO, runs, fingerprint: fingerprint(), loads, idle });
    const told = `the math@1 document's frame time over its hand-written expansion's, ${FRAMES} frames a run: ${runs.map((x) => x.toFixed(4)).join(', ')} against ${EQUAL_RATIO}, cores idle ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, loads ${loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(`${ID} ${told}`);
    expect(v.status, told).not.toBe('FAIL');
    if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
  }, BUILD_MS + (RUNS + 2) * RUN_MS);
});
