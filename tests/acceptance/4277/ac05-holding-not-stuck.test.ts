import { describe, expect, it } from 'vitest';
import { AC, IN_CUP, MEASURE, brief, cupGoal, failuresStarting, playtest, playtestCheck, reachWrong, recorded, touchedThenHeld } from './helpers.ts';

const STUCK = { measure: MEASURE, within: { steps: 30 } };
const stopsAt300 = (inCup: (step: number) => number) => recorded((path, step) => (path === IN_CUP ? inCup(step) : path === MEASURE ? Math.min(step, 300) : 0));

describe(`AC5 ${AC[5]} a run that is holding a goal isn't stuck`, () => {
  it(`AC5 ${AC[5]} a measure that stops at step 300 inside the cup, under within {steps: 30} and the 60-step hold, is reached at step 359 and never stuck`, async () => {
    const r = await playtestCheck(stopsAt300(touchedThenHeld).play, playtest({ stuck: STUCK, goals: [cupGoal({ steps: 60 })] }));
    expect(failuresStarting(r, 'playtest.stuck').map((f) => f.message), `no run is stuck: ${brief(r)}`).toEqual([]);
    expect(reachWrong(r, { from_step: 300, step: 359 }), `each run reaches cup at step 359, held from step 300: ${brief(r)}`).toEqual([]);
    expect([r.outcome, r.testsRun, r.failures], `the check passes, its 3 runs counted: ${brief(r)}`).toEqual(['passed', 3, []]);
  });

  it(`AC5 ${AC[5]} its twin that stops at step 300 with in_cup at 0 is stuck from step 300`, async () => {
    const r = await playtestCheck(stopsAt300(() => 0).play, playtest({ stuck: STUCK, goals: [cupGoal({ steps: 60 })] }));
    expect((r.runs ?? []).map((x) => [x['outcome']['kind'], x['outcome']['from_step']]), `each run is stuck, its measure last moving at step 300: ${brief(r)}`).toEqual([['stuck', 300], ['stuck', 300], ['stuck', 300]]);
    expect(failuresStarting(r, 'playtest.stuck').length, `the check fails playtest.stuck for each run: ${brief(r)}`).toBe(3);
  });
});
