import { describe, expect, it } from 'vitest';
import { ID } from './criteria.ts';
import { KIT_CALLS, MAC_TARGET, TIMEOUT, WASM_TARGET, heldFixtures, kitRun, onNative, onReferenceMac, onWasm32, type Replies } from './helpers.ts';
import { ownFailures, rapierFailures, report, rowFailures } from './judge.ts';
import { worldFailures } from './worlds.ts';

function judged(replies: Replies, target: string): string[] {
  const { run, problem } = kitRun(replies);
  if (!run) return [problem];
  const { failures, rows } = rowFailures(run);
  return [...rapierFailures(run, target), ...failures, ...ownFailures(rows), ...worldFailures(run.fixtures)];
}

describe(`${ID} Rapier 0.36.1 passes the behavior kit on both targets`, () => {
  it(`${ID} on macOS arm64 the debug deep-physics, Rapier 0.36.1, passes every fixture within its tolerance and its report lists each fixture's measured value beside its answer`, () => {
    onReferenceMac();
    const failures = judged(onNative(KIT_CALLS), MAC_TARGET);
    expect(failures, report(failures, 'the kit on macOS arm64')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} in the physics crate's wasm32 build Rapier 0.36.1 passes every fixture within its tolerance and its report lists each fixture's measured value beside its answer`, () => {
    const failures = judged(onWasm32(KIT_CALLS), WASM_TARGET);
    expect(failures, report(failures, 'the kit in wasm32')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} each fixture of the kit runs in the world its own issue sets: its gravity, step rate and substeps`, () => {
    const replies = onNative([{ call: 'behavior_fixtures' }]);
    expect(replies.problem, 'the debug deep-physics answers behavior_fixtures').toBe('');
    const { fixtures, problem } = heldFixtures(replies.what, replies.replies[0]);
    expect(problem, 'the kit holds its fixtures as data').toBe('');
    const failures = worldFailures(fixtures);
    expect(failures, report(failures, "fixtures whose world is not the one their issue sets")).toEqual([]);
  }, TIMEOUT);
});
