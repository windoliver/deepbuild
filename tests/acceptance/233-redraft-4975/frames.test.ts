import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INSTANCES, PLANT, TIMES, build, cleanUp, handDoc, judgeFrames, mathDoc, present, ranCount, scratch, shown, type Reply, type Shown } from './helpers.ts';

const ID = '#233.f4f81b7b';

let bins = '';
let built = 'the build did not run';
let math: Shown;
let hand: Shown;
let expansions: Reply[] = [];

beforeAll(() => {
  bins = scratch();
  built = build(bins);
  if (built) return;
  math = present(join(bins, 'deep-show'), mathDoc());
  expansions = (math.presented['expansions'] ?? []) as Reply[];
  hand = present(join(bins, 'deep-show'), handDoc(mathDoc(), expansions));
},
// deadline: the release build of deep-show and deep-gpu, then two scenarios of seconds each
20 * 60_000);

afterAll(() => cleanUp());

function expanded(): void {
  expect(built, built).toBe('');
  expect(math.problem, `the math@1 document: ${math.problem}`).toBe('');
  expect(expansions.map((e) => [e['instance'], e['kind']]), `deep show expands each recipe instance at check: ${shown(expansions, 1500)}`).toEqual(Object.entries(INSTANCES).sort());
  const kinds = expansions.flatMap((e) => Object.values((e['derived'] ?? {}) as Reply).map((d) => (d as Reply)['kind']));
  expect(kinds.filter((k) => k === 'scale@1').length, `the axes expand to a scale@1 per axis: ${shown(kinds)}`).toBe(2);
  expect(kinds.filter((k) => k === 'axis@1').length, `the axes expand to an axis@1 per axis: ${shown(kinds)}`).toBe(2);
  expect(hand.problem, `the expansion written by hand: ${hand.problem}`).toBe('');
  expect(hand.frames.some((f) => ranCount(f) > 0), `the hand-written expansion's frames run nodes: ${shown(hand.frames.map(ranCount))}`).toBe(true);
}

describe(`${ID} a math@1 document costs nothing per frame beyond the items it expands into`, () => {
  it(`${ID} each of ${TIMES.length} frames of a math@1 document runs no node beyond what the same frame of its expansion written by hand runs`, () => {
    expanded();
    const verdict = judgeFrames(math.frames, hand.frames, expansions);
    expect(verdict.reason, `nodes that ran per frame, math@1 ${shown(math.frames.map(ranCount))} against hand-written ${shown(hand.frames.map(ranCount))}`).toBe('');
    expect(verdict.status).toBe('PASS');
  },
  // deadline: comparing replies already read
  60_000);

  it(`${ID} a planted pack that expands again each frame adds work to every frame and fails, naming the recipe`, () => {
    expanded();
    const planted = present(join(bins, 'deep-show'), mathDoc(), PLANT);
    expect(planted.problem, `the math@1 document under the plant ${PLANT}: ${planted.problem}`).toBe('');
    const verdict = judgeFrames(planted.frames, hand.frames, expansions);
    expect(verdict.extra.every((n) => n > 0), `every sampled frame does more work than the hand-written expansion's: ${shown(verdict.extra)}`).toBe(true);
    expect(verdict.status, verdict.reason).toBe('FAIL');
    for (const kind of Object.values(INSTANCES)) expect(verdict.reason, `the failure names the recipe ${kind}`).toContain(`recipe ${kind}`);
  },
  // deadline: one scenario of seconds
  10 * 60_000);
});
