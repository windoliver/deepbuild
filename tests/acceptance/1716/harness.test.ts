import { afterAll, describe, expect, it } from 'vitest';
import { FOLLOWS, MINUTE, OTHER_WORDS, RUN_TIMEOUT_MS, SKIPS_STEP_2, STEPS, STEPS_READ, deviationProblems, followedProblems, harnessRun, removeTemp } from './helpers.ts';

afterAll(removeTemp);

describe('#1716 the agent harness moves on from the run\'s record, never from the model\'s wording', () => {
  it(`${STEPS_READ} a scripted turn that ends on other words than step ${STEPS.length}'s exact line reads INCONCLUSIVE at that turn's end, naming step ${STEPS.length}, without waiting out the ${RUN_TIMEOUT_MS} ms timeout; the same script followed reads PASS`, async () => {
    const [followed, other] = await Promise.all([harnessRun(FOLLOWS), harnessRun(OTHER_WORDS)]);
    expect([...followedProblems(followed), ...deviationProblems(other, STEPS.length, 'ended its turn on other words')]).toEqual([]);
  // deadline: two harness runs at once, each bounded by its own 2-minute timeout and then killed 2 minutes past it
  }, 5 * MINUTE);

  it(`${STEPS_READ} a scripted turn that skips step 2 and ends on the exact line reads INCONCLUSIVE at that turn's end, naming step 2, without waiting out the ${RUN_TIMEOUT_MS} ms timeout`, async () => {
    const skipped = await harnessRun(SKIPS_STEP_2);
    expect(deviationProblems(skipped, 2, 'was skipped: its command never ran')).toEqual([]);
  // deadline: one harness run, bounded by its own 2-minute timeout and then killed 2 minutes past it
  }, 5 * MINUTE);
});
