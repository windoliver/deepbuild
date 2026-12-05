import { describe, it } from 'vitest';
import { expectProblemsNaming, prebuild, sameRunProblems, stepped, titlePrefix, TEST_LIMIT_MS } from './helpers.ts';
import { DOWNSTREAM, STEPS, fourWorlds } from './fixtures.ts';
import { readOrderProblems, readingRuns } from './reading.ts';

prebuild();
const ID = titlePrefix(6);
const FINISH_ORDER = 'steps_merge_in_finish_order';

describe(`${ID} planted schedulers`, () => {
  it(`${ID} a scheduler that runs two steps with a read between them at once fails criterion 4, naming the world that reads`, () => {
    const { one, pooled } = readingRuns('steps_with_read_run_at_once');
    expectProblemsNaming(readOrderProblems(one, pooled), [DOWNSTREAM], 'steps_with_read_run_at_once');
  }, TEST_LIMIT_MS);

  it(`${ID} a scheduler that merges results in the order they finish fails criterion 2`, () => {
    const one = stepped(fourWorlds(), STEPS, { threads: 1 }, true, 'the four worlds on one thread');
    const problems: string[] = [];
    for (const order of ['document', 'reverse'] as const) {
      for (const threads of [1, 2, 4]) {
        problems.push(...sameRunProblems(one, stepped(fourWorlds(order), STEPS, { threads, planted: FINISH_ORDER }, true, `the four worlds in ${order} order on a pool of ${threads} under ${FINISH_ORDER}`)));
      }
    }
    expectProblemsNaming(problems, [FINISH_ORDER], FINISH_ORDER);
  }, TEST_LIMIT_MS);
});
