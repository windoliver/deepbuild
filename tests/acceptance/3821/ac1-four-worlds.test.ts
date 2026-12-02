import { describe, expect, it } from 'vitest';
import { checkpointsHeldProblems, expectNoProblems, prebuild, sameRunProblems, stepped, titlePrefix, unorderedProblems, TEST_LIMIT_MS } from './helpers.ts';
import { STEPS, WORLDS, fourWorlds } from './fixtures.ts';

prebuild();
const ID = titlePrefix(1);

describe(`${ID} four worlds of 200 bodies with no read between them`, () => {
  it(`${ID} on a pool of 4 give the same full-state hash at every step, the same checkpoints and the same bake bytes as on one thread, over 1,000 steps`, () => {
    const fixture = fourWorlds();
    const one = stepped(fixture, STEPS, { threads: 1 }, true, 'the four worlds on one thread');
    const four = stepped(fixture, STEPS, { threads: 4 }, true, 'the four worlds on a pool of 4');
    expect(Object.keys(one.hashes).sort(), 'the plan steps the four worlds').toEqual([...WORLDS]);
    expectNoProblems([...unorderedProblems(four, WORLDS), ...checkpointsHeldProblems(one, WORLDS)], 'the four worlds, unordered and checkpointed');
    expectNoProblems(sameRunProblems(one, four), 'the pool of 4 against one thread');
  }, TEST_LIMIT_MS);
});
