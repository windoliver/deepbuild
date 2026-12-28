import { describe, expect, it } from 'vitest';
import {
  AC, COLOR_FLOOR, DRAFTED_WRITTEN_SHARE, OFF_MODAL_FLOOR, TENTH_HEIGHT_M, TIMEOUT, WHOLE_HEIGHT_M, budgetCall, columnsDoc, gpuVerdict,
  guardOf, requireMac, runFrameBudget, show, useDeepGpu, useTemp, writeDoc, type JsonObject,
} from './helpers.ts';

const bin = useDeepGpu();
const temp = useTemp();

function columnsReply(heightM: number, planted?: string): JsonObject {
  requireMac();
  const dir = temp();
  const call = budgetCall(writeDoc(dir, 'columns', columnsDoc(heightM)), { written_share: DRAFTED_WRITTEN_SHARE });
  return runFrameBudget(bin(), dir, call, planted);
}

function tenthProblems(reply: JsonObject): string[] {
  const problems: string[] = [];
  if (reply['verdict'] !== 'INCONCLUSIVE') problems.push(`the fixture wrote a tenth of its frame, yet the reading is ${show(reply['verdict'])}, not INCONCLUSIVE`);
  if (gpuVerdict(reply) === 'PASS') problems.push('the GPU limit reads PASS on a frame a tenth of which was written');
  const guard = guardOf(reply);
  if (!guard) return [...problems, `the reply states no guard with the share written: ${show(reply, 800)}`];
  if (!(Math.abs(guard.written - 0.1) <= 0.02)) problems.push(`the guard names ${guard.written} of the frame written, where the fixture wrote 0.1`);
  if (guard.written_share !== DRAFTED_WRITTEN_SHARE) problems.push(`the guard holds the frame to ${guard.written_share}, not the declared ${DRAFTED_WRITTEN_SHARE}`);
  if (show(guard.fails) !== show(['written'])) problems.push(`the guard's fails are ${show(guard.fails)}, where only the share written is under its floor (${guard.colors} colors, ${guard.off_modal} off the most common)`);
  return problems;
}

describe(`${AC[2]} a frame its passes wrote under the declared share is never a PASS`, () => {
  it(`${AC[2]} forty colored columns drawn into a tenth of the frame read INCONCLUSIVE, naming 0.1 written under the declared 0.9`, () => {
    expect(tenthProblems(columnsReply(TENTH_HEIGHT_M))).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} the same columns drawn over the whole frame read their result, PASS at 1 ms, with the guard passed`, () => {
    const reply = columnsReply(WHOLE_HEIGHT_M);
    const guard = guardOf(reply);
    expect(guard, `the reply states the guard: ${show(reply, 800)}`).not.toBeNull();
    expect(guard!.fails, 'no guard fails').toEqual([]);
    expect(guard!.written, 'the whole frame is written').toBeGreaterThanOrEqual(DRAFTED_WRITTEN_SHARE);
    expect(guard!.colors, 'forty colors held').toBeGreaterThanOrEqual(COLOR_FLOOR);
    expect(guard!.off_modal, 'most pixels off the most common color').toBeGreaterThanOrEqual(OFF_MODAL_FLOOR);
    expect(reply['verdict'], 'the time decides: 1 ms against the showpiece limit on the reference Mac').toBe('PASS');
    expect(gpuVerdict(reply)).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[2]} the planted counts_clear_as_written reads the tenth fixture's result and fails this criterion`, () => {
    expect(tenthProblems(columnsReply(TENTH_HEIGHT_M, 'counts_clear_as_written')), 'the criterion catches it').not.toEqual([]);
  }, TIMEOUT);
});
