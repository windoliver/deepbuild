import { describe, expect, it } from 'vitest';
import { AC, GOAL, IN_CUP, brief, cupGoal, failuresStarting, names, playtest, playtestCheck, reachedRuns, recorded, touchedThenHeld } from './helpers.ts';

describe(`AC3 ${AC[3]} a goal still holding when the span runs out isn't reached`, () => {
  it(`AC3 ${AC[3]} with the span cut to 341 steps each run ends ended and the check fails playtest.goal_missed, naming 41 steps held of 60`, async () => {
    const replica = recorded((path, step) => (path === IN_CUP ? touchedThenHeld(step) : 0));
    const r = await playtestCheck(replica.play, playtest({ span: { steps: 341 }, goals: [cupGoal({ steps: 60 })] }));
    expect(r.outcome, `no run reaches cup, so the check fails: ${brief(r)}`).toBe('failed');
    expect(r.testsRun, `its 3 runs are counted: ${brief(r)}`).toBe(3);
    expect(reachedRuns(r).map((x) => x['test']), `no run reaches cup: ${brief(r)}`).toEqual([]);
    expect((r.runs ?? []).map((x) => x['outcome']['kind']), `each run ends ended: ${brief(r)}`).toEqual(['ended', 'ended', 'ended']);
    const missed = failuresStarting(r, 'playtest.goal_missed').filter((f) => names(`${f.test} ${f.message}`, GOAL));
    expect(missed.length, `a playtest.goal_missed failure names ${GOAL}: ${brief(r)}`).toBeGreaterThan(0);
    expect(missed.some((f) => names(f.message, '41') && names(f.message, '60')), `it names 41 steps held of 60: ${brief(r)}`).toBe(true);
  });
});
