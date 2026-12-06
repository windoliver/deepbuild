import { describe, expect, it } from 'vitest';
import {
  BUILD_MS, HAND_DOC, ID, MATH_DOC, PLANTED_EXPANDS_EACH_FRAME, RUN_MS, evalCall, evaluated, mathDocument, presentedClean, runShow, scenario, showCall,
  useBuild, useTemp, workBeyondHand, writtenByHand, type JsonObject,
} from './helpers.ts';

const bin = useBuild('debug');
const temp = useTemp();
const TIMES = [0, 0.5, 0.55, 1.25, 2.5, 4.95];

function handWritten(show: string): JsonObject {
  const doc = mathDocument();
  const [presented] = runShow(show, scenario(temp(), [showCall(MATH_DOC, doc)]));
  presentedClean(presented!, 'the math@1 document');
  const { document, derived } = writtenByHand(doc, presented!);
  expect(derived.length, 'math.axes and math.plot expand into items').toBeGreaterThan(0);
  return document;
}

function extraWorkPerFrame(show: string, hand: JsonObject, planted?: string): string[] {
  const doc = mathDocument();
  const calls = [showCall(MATH_DOC, doc), showCall(HAND_DOC, hand), ...TIMES.flatMap((t) => [evalCall(MATH_DOC, t), evalCall(HAND_DOC, t)])];
  const replies = runShow(show, scenario(temp(), calls, planted));
  presentedClean(replies[0]!, 'the math@1 document');
  presentedClean(replies[1]!, 'its expansion written by hand');
  return TIMES.flatMap((t, k) => {
    const mathNodes = evaluated(replies[2 + 2 * k]!, `the math@1 document at ${t} s`);
    const handNodes = evaluated(replies[3 + 2 * k]!, `the hand-written expansion at ${t} s`);
    expect(handNodes.some((n) => n['run'] === 'ran'), `the hand-written expansion runs work at ${t} s`).toBe(true);
    return workBeyondHand(mathNodes, handNodes, doc).map((w) => `at ${t} s: ${w}`);
  });
}

describe(`${ID} a math@1 document's frame against its expansion written by hand`, () => {
  it(`${ID} a math@1 document runs no work per frame beyond the items it expands into, and a planted pack that expands again each frame adds work and fails, naming the recipe`, () => {
    const show = bin();
    const hand = handWritten(show);
    const clean = extraWorkPerFrame(show, hand);
    expect(clean, `work the math@1 document ran beyond its hand-written expansion:\n  ${clean.join('\n  ')}`).toEqual([]);
    const planted = extraWorkPerFrame(show, hand, PLANTED_EXPANDS_EACH_FRAME);
    expect(planted.length, 'the planted pack that expands again each frame adds work').toBeGreaterThan(0);
    for (const recipe of ['math.axes@1', 'math.plot@1']) {
      expect(planted.some((w) => w.includes(`recipe ${recipe}`)), `the planted pack's added work names ${recipe}:\n  ${planted.join('\n  ')}`).toBe(true);
    }
  }, BUILD_MS + 3 * RUN_MS);
});
