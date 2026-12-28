import { describe, expect, it } from 'vitest';
import { AC, IN_CUP, brief, cupGoal, playtest, playtestCheck, reachWrong, recorded } from './helpers.ts';

describe(`AC7 ${AC[7]} a hold counts from the run's first step, a save's for a run from a save`, () => {
  it(`AC7 ${AC[7]} a run from a save taken at step 320, whose in_cup has read 1 since step 300, is reached at step 379, held from step 320`, async () => {
    const replica = recorded((path, step) => (path === IN_CUP && step >= 300 ? 1 : 0), { save: 320 });
    const r = await playtestCheck(replica.play, playtest({ from: { save: 'cup-save-320' }, span: { steps: 200 }, goals: [cupGoal({ steps: 60 })] }));
    expect([r.outcome, r.testsRun, r.failures], `the check passes, its 3 runs counted: ${brief(r)}`).toEqual(['passed', 3, []]);
    expect(reachWrong(r, { from_step: 320, step: 379 }), `each run reaches cup at step 379, held from step 320, the 20 steps before the save not counted: ${brief(r)}`).toEqual([]);
  });
});
