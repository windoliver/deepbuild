import { describe, expect, it } from 'vitest';
import { AC, IN_CUP, brief, cupGoal, playtest, playtestCheck, reachWrong, recorded, touchedThenHeld } from './helpers.ts';

const atRate = (hz: number) => recorded((path, step) => (path === IN_CUP ? touchedThenHeld(step) : 0), { hz });

describe(`AC4 ${AC[4]} a hold in seconds is the piece's steps, rounded up`, () => {
  it(`AC4 ${AC[4]} hold: 0.5 is 60 steps at 120 a second and 30 at 60 a second; hold: 0.51 at 120 a second is 62`, async () => {
    const half120 = await playtestCheck(atRate(120).play, playtest({ goals: [cupGoal(0.5)] }));
    expect(reachWrong(half120, { from_step: 300, step: 359 }), `hold 0.5 at 120 a second: reached at step 359, held from step 300: ${brief(half120)}`).toEqual([]);
    const half60 = await playtestCheck(atRate(60).play, playtest({ goals: [cupGoal(0.5)] }));
    expect(reachWrong(half60, { from_step: 300, step: 329 }), `hold 0.5 at 60 a second: 30 steps, reached at step 329, held from step 300: ${brief(half60)}`).toEqual([]);
    const over120 = await playtestCheck(atRate(120).play, playtest({ goals: [cupGoal(0.51)] }));
    expect(reachWrong(over120, { from_step: 300, step: 361 }), `hold 0.51 at 120 a second: 61.2 rounded up to 62 steps, reached at step 361, held from step 300: ${brief(over120)}`).toEqual([]);
  });
});
