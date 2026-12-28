import { describe, expect, it } from 'vitest';
import { AC, IN_CUP, brief, cupGoal, failuresStarting, names, playtest, playtestCheck, reachWrong, recorded, touchedThenHeld } from './helpers.ts';
import { plantedResult, takesFirstTrueStep } from './planted.ts';

const HOLD = { steps: 60 };
const heldFixture = () => recorded((path, step) => (path === IN_CUP ? touchedThenHeld(step) : 0));

describe(`AC1 ${AC[1]} a goal with a hold of 60 steps is reached at the 60th step in a row its test is true`, () => {
  it(`AC1 ${AC[1]} in_cup reads 1 at steps 100 to 111 and from 300: with hold {steps: 60} the goal is reached at step 359, held from step 300; with no hold at step 100`, async () => {
    const held = await playtestCheck(heldFixture().play, playtest({ goals: [cupGoal(HOLD)] }));
    expect([held.outcome, held.testsRun, held.failures], `under the hold the check passes, its 3 runs counted: ${brief(held)}`).toEqual(['passed', 3, []]);
    expect(reachWrong(held, { from_step: 300, step: 359 }), `each run reaches cup at step 359, held from step 300: ${brief(held)}`).toEqual([]);

    const bare = await playtestCheck(heldFixture().play, playtest({ goals: [cupGoal()] }));
    expect([bare.outcome, bare.testsRun, bare.failures], `with no hold the check passes, its 3 runs counted: ${brief(bare)}`).toEqual(['passed', 3, []]);
    expect(reachWrong(bare, { from_step: 100, step: 100 }), `each run reaches cup at step 100, held from step 100: ${brief(bare)}`).toEqual([]);
  });

  it(`AC1 ${AC[1]} a replay that reaches the goal at another step than its run fails playtest.replay, naming the run`, async () => {
    const replica = recorded((path, step, at) => (path !== IN_CUP ? 0 : at.replay && step === 330 ? 0 : touchedThenHeld(step)));
    const r = await playtestCheck(replica.play, playtest({ goals: [cupGoal(HOLD)] }));
    expect(r.outcome, `the runs reach cup at step 359 and their replays at step 390, so the check fails: ${brief(r)}`).toBe('failed');
    const replays = failuresStarting(r, 'playtest.replay');
    for (const i of [0, 1, 2]) {
      expect(replays.some((f) => names(`${f.test} ${f.message}`, `bot 0 run ${i}`)), `a playtest.replay failure names bot 0 run ${i}: ${brief(r)}`).toBe(true);
    }
  });

  it(`AC1 ${AC[1]} a planted judge that takes the first true step reads 100 under the hold and fails, naming both steps`, async () => {
    const input = playtest({ goals: [cupGoal(HOLD)] });
    const planted = await plantedResult(takesFirstTrueStep, heldFixture().play, input, HOLD.steps);
    expect(planted.runs?.map((x) => x['outcome']['step']), 'the planted judge reads step 100 in each run').toEqual([100, 100, 100]);
    const faults = reachWrong(planted, { from_step: 300, step: 359 });
    expect(faults.length, `this criterion's judge faults the planted judge: ${faults.join(' | ')}`).toBeGreaterThan(0);
    expect(faults.every((f) => names(f, 'step 100') && names(f, 'step 359')), `each fault names step 100 and step 359: ${faults.join(' | ')}`).toBe(true);
  });
});
