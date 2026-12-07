import { describe, expect, it } from 'vitest';
import {
  AC, COLOR_FLOOR, TIMEOUT, budgetCall, flatDoc, gpuVerdict, guardOf, requireMac, runFrameBudget, show, useDeepGpu, useTemp, writeDoc,
  type JsonObject,
} from './helpers.ts';

const bin = useDeepGpu();
const temp = useTemp();

function flatFrameProblems(reply: JsonObject): string[] {
  const problems: string[] = [];
  if (reply['verdict'] !== 'INCONCLUSIVE') problems.push(`the frame held one color, yet the reading is ${show(reply['verdict'])}, not INCONCLUSIVE`);
  if (gpuVerdict(reply) === 'PASS') problems.push('the GPU limit reads PASS on a frame of one color');
  const guard = guardOf(reply);
  if (!guard) return [...problems, `the reply states no guard with the colors the frame held: ${show(reply, 800)}`];
  if (guard.colors !== 1) problems.push(`the guard names ${guard.colors} colors, where the timed frame held 1`);
  if (!guard.fails.includes('colors')) problems.push(`the guard's fails ${show(guard.fails)} don't name colors, under the floor of ${COLOR_FLOOR}`);
  return problems;
}

function flatReply(planted?: string): JsonObject {
  requireMac();
  const dir = temp();
  return runFrameBudget(bin(), dir, budgetCall(writeDoc(dir, 'flat', flatDoc())), planted);
}

describe(`${AC[1]} a timed frame of one color is never a PASS`, () => {
  it(`${AC[1]} a fixture whose timed frame is one color reads INCONCLUSIVE, naming the 1 color it held`, () => {
    expect(flatFrameProblems(flatReply())).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} the planted judges_time_alone answers PASS on the one-color fixture and fails this criterion`, () => {
    const reply = flatReply('judges_time_alone');
    expect(reply['verdict'], 'the judge that reads the time alone answers PASS at 1 ms against the showpiece limit').toBe('PASS');
    expect(flatFrameProblems(reply), 'the criterion catches it').not.toEqual([]);
  }, TIMEOUT);
});
