import { describe, expect, it } from 'vitest';
import { expectNoProblems, planOrderProblems, prebuild, titlePrefix, TEST_LIMIT_MS } from './helpers.ts';
import { DOWNSTREAM, UPSTREAM } from './fixtures.ts';
import { readOrderProblems, readingRuns } from './reading.ts';

prebuild();
const ID = titlePrefix(4);

describe(`${ID} world_b reads world_a's output at the same step`, () => {
  it(`${ID} on a pool of 4 world_a steps before world_b: the plan lists the two as ordered and every hash equals the one-thread run`, () => {
    const { one, pooled } = readingRuns();
    expect(Object.keys(one.hashes).sort(), 'the plan steps the two worlds').toEqual([UPSTREAM, DOWNSTREAM]);
    expectNoProblems(planOrderProblems(one, UPSTREAM, DOWNSTREAM), 'the one-thread plan');
    expectNoProblems(readOrderProblems(one, pooled), 'the pool of 4 against one thread');
  }, TEST_LIMIT_MS);
});
