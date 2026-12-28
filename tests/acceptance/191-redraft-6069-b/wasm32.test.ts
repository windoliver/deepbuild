import { describe, expect, test } from 'vitest';
import { CRITERION } from './criteria.ts';
import { CALLS, TIMEOUT, WASM32, askWasm32 } from './helpers.ts';
import { judge, listed } from './judge.ts';

describe(`${CRITERION} the behavior kit on Rapier 0.36.1, the physics crate's wasm32 build`, () => {
  test(`${CRITERION} wasm32: Rapier 0.36.1 passes every fixture within its tolerance, each in the world its own issue sets, and the kit's report lists each fixture's measured value beside its answer`, () => {
    const run = askWasm32(CALLS);
    expect(run.problem, `${run.what} answers the kit's calls`).toBe('');
    const { failures, rows } = judge(run.replies, WASM32);
    console.log(listed(rows, WASM32));
    expect(failures, `${failures.length} failures on ${WASM32}:\n${failures.join('\n')}`).toEqual([]);
  }, TIMEOUT);
});
