import { describe, expect, test } from 'vitest';
import { CRITERION } from './criteria.ts';
import { CALLS, MAC_ARM64, TIMEOUT, askNative, macArm64OrBlocked } from './helpers.ts';
import { judge, listed } from './judge.ts';

describe(`${CRITERION} the behavior kit on Rapier 0.36.1, macOS arm64`, () => {
  test(`${CRITERION} macOS arm64: Rapier 0.36.1 passes every fixture within its tolerance, each in the world its own issue sets, and the kit's report lists each fixture's measured value beside its answer`, () => {
    macArm64OrBlocked();
    const run = askNative(CALLS);
    expect(run.problem, `${run.what} answers the kit's calls`).toBe('');
    const { failures, rows } = judge(run.replies, MAC_ARM64);
    console.log(listed(rows, MAC_ARM64));
    expect(failures, `${failures.length} failures on ${MAC_ARM64}:\n${failures.join('\n')}`).toEqual([]);
  }, TIMEOUT);
});
