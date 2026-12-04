import { describe, expect, it } from 'vitest';
import { AC, IN_CUP, brief, cupGoal, names, playtest, playtestCheck, reachWrong, recorded, touchedThenHeld } from './helpers.ts';
import { countsTrueStepsInAll, plantedResult } from './planted.ts';

const HOLD = { steps: 60 };
const heldFixture = () => recorded((path, step) => (path === IN_CUP ? touchedThenHeld(step) : 0));

describe(`AC2 ${AC[2]} a hold counts true steps in a row, never in all`, () => {
  it(`AC2 ${AC[2]} the 12 true steps at 100 to 111 don't count toward the hold: the goal is reached at step 359, not 347`, async () => {
    const r = await playtestCheck(heldFixture().play, playtest({ goals: [cupGoal(HOLD)] }));
    expect(reachWrong(r, { from_step: 300, step: 359 }), `each run reaches cup at step 359, held from step 300: ${brief(r)}`).toEqual([]);
  });

  it(`AC2 ${AC[2]} a planted judge that counts true steps in all reads step 347 on the same fixture and fails`, async () => {
    const input = playtest({ goals: [cupGoal(HOLD)] });
    const planted = await plantedResult(countsTrueStepsInAll, heldFixture().play, input, HOLD.steps);
    expect(planted.runs?.map((x) => x['outcome']['step']), 'the planted judge reads step 347 in each run').toEqual([347, 347, 347]);
    const faults = reachWrong(planted, { from_step: 300, step: 359 });
    expect(faults.length, `this criterion's judge faults the planted judge: ${faults.join(' | ')}`).toBeGreaterThan(0);
    expect(faults.every((f) => names(f, 'step 347') && names(f, 'step 359')), `each fault names step 347 and step 359: ${faults.join(' | ')}`).toBe(true);
  });
});
