import { describe, expect, it } from 'vitest';
import { AC, IN_CUP, bot, brief, cupGoal, failuresStarting, names, playtest, playtestCheck, reachedRuns, recorded, runIndexOf } from './helpers.ts';

const HOLD = { steps: 60 };
const RUNS = 20;

const twelveTouchFiveHold = () => recorded((path, step, at) => {
  if (path !== IN_CUP) return 0;
  const i = runIndexOf(at.seed, RUNS);
  if (i < 5) return step >= 300 ? 1 : 0;
  if (i < 12) return step === 300 ? 1 : 0;
  return 0;
});

const holderAndToucher = () => recorded((path, step, at) => {
  if (path !== IN_CUP) return 0;
  return at.who === 'holder' ? (step >= 300 ? 1 : 0) : step === 300 ? 1 : 0;
});

describe(`AC6 ${AC[6]} a bot's share and expect read the goal at the step it was reached`, () => {
  it(`AC6 ${AC[6]} of 20 runs where 12 touch the goal for one step and 5 hold it for 60, the goal is reached in 5 with the hold and 12 without, and the share is read over those counts`, async () => {
    const band = { share: { cup: [0.25, 0.25] } };
    const held = await playtestCheck(twelveTouchFiveHold().play, playtest({ runs: RUNS, bots: [bot('holder', band)], goals: [cupGoal(HOLD)] }));
    expect(reachedRuns(held).length, `with the hold cup is reached in 5 runs: ${brief(held)}`).toBe(5);
    expect([held.outcome, held.testsRun, held.failures], `and the share 5 of 20 lies in [0.25, 0.25]: ${brief(held)}`).toEqual(['passed', RUNS, []]);

    const bare = await playtestCheck(twelveTouchFiveHold().play, playtest({ runs: RUNS, bots: [bot('holder', band)], goals: [cupGoal()] }));
    expect(reachedRuns(bare).length, `with no hold cup is reached in 12 runs: ${brief(bare)}`).toBe(12);
    expect(failuresStarting(bare, 'playtest.band').length, `and the share 12 of 20 lies outside [0.25, 0.25]: ${brief(bare)}`).toBe(1);
  });

  it(`AC6 ${AC[6]} a bot with expect {cup: miss} whose runs only touch the goal passes with the hold and fails playtest.expect without it`, async () => {
    const bots = (hold?: unknown) => playtest({ bots: [bot('holder'), bot('toucher', { expect: { cup: 'miss' } })], goals: [cupGoal(hold)] });
    const held = await playtestCheck(holderAndToucher().play, bots(HOLD));
    expect([held.outcome, held.testsRun, held.failures], `with the hold the toucher's runs never reach cup and the check passes, 6 runs counted: ${brief(held)}`).toEqual(['passed', 6, []]);

    const bare = await playtestCheck(holderAndToucher().play, bots());
    expect(bare.outcome, `with no hold the toucher's runs reach cup at step 300: ${brief(bare)}`).toBe('failed');
    const expected = failuresStarting(bare, 'playtest.expect');
    for (const i of [0, 1, 2]) {
      expect(expected.some((f) => names(`${f.test} ${f.message}`, `bot 1 run ${i}`) && names(f.message, 'step 300')), `playtest.expect names bot 1 run ${i} and step 300: ${brief(bare)}`).toBe(true);
    }
  });
});
