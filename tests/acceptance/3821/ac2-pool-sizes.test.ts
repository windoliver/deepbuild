import { describe, it } from 'vitest';
import { expectNoProblems, prebuild, sameRunProblems, stepped, titlePrefix, TEST_LIMIT_MS } from './helpers.ts';
import { STEPS, fourWorlds } from './fixtures.ts';

prebuild();
const ID = titlePrefix(2);

describe(`${ID} the four worlds at every pool size and in either document order`, () => {
  it(`${ID} at pool sizes 1, 2 and 4, listed in document order and in reverse, every run equals the one-thread run in document order`, () => {
    const one = stepped(fourWorlds(), STEPS, { threads: 1 }, true, 'the four worlds on one thread');
    const problems: string[] = [];
    for (const order of ['document', 'reverse'] as const) {
      for (const threads of [1, 2, 4]) {
        if (order === 'document' && threads === 1) continue;
        problems.push(...sameRunProblems(one, stepped(fourWorlds(order), STEPS, { threads }, true, `the four worlds in ${order} order on a pool of ${threads}`)));
      }
    }
    expectNoProblems(problems, 'five runs against the one-thread run');
  }, TEST_LIMIT_MS);
});
