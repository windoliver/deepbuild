import { describe, expect, it } from 'vitest';
import { AC, GOAL, IN_CUP, brief, cupGoal, names, playtest, playtestCheck, recorded, touchedThenHeld } from './helpers.ts';

const CASES: [string, unknown][] = [['hold: 0', 0], ['hold: {steps: 0}', { steps: 0 }], ['a hold of 342 steps over a span of 341', { steps: 342 }]];

describe(`AC8 ${AC[8]} a hold of no steps or longer than the span is refused before any run, naming the goal`, () => {
  for (const [what, hold] of CASES) {
    it(`AC8 ${AC[8]} ${what} is refused before any run, naming the goal`, async () => {
      const replica = recorded((path, step) => (path === IN_CUP ? touchedThenHeld(step) : 0));
      const r = await playtestCheck(replica.play, playtest({ span: { steps: 341 }, goals: [cupGoal(hold)] }));
      expect(r.outcome, `the check doesn't pass: ${brief(r)}`).not.toBe('passed');
      expect(r.testsRun, `it counts no run: ${brief(r)}`).toBe(0);
      expect(replica.calls.filter((c) => (c['span'] as { steps?: number } | undefined)?.steps !== 0).length, `every play it asked for is of no step: ${brief(r)}`).toBe(0);
      expect(r.failures.some((f) => names(`${f.test} ${f.message}`, GOAL)), `a failure names the goal ${GOAL}: ${brief(r)}`).toBe(true);
    });
  }
});
