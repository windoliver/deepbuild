import { describe, expect, test } from 'vitest';
import { ABOVE_ZERO_ONLY, AC, BALL, TIMEOUT, ask, ballOnSlopeWorld, check, prebuild, quietFailures, refusalFailures, sameRatio, warningFailures } from './helpers.ts';

prebuild(['shipped']);

const HEAVY = 3.48;
const LIGHT = 0.000004;
const OWN = 0.004;

describe(`${AC[2]} a 1 kg ball of radius 0.1 m is flagged at 870 and at 0.001 times its shape's moment, and not at its own`, () => {
  test(`${AC[2]} the ball written with [3.48, 3.48, 3.48] raises the warning with a ratio of 870, with [0.000004, 0.000004, 0.000004] with a ratio of 0.001, and with its own [0.004, 0.004, 0.004] raises nothing`, () => {
    const run = ask([check(ballOnSlopeWorld([HEAVY, HEAVY, HEAVY])), check(ballOnSlopeWorld([LIGHT, LIGHT, LIGHT])), check(ballOnSlopeWorld([OWN, OWN, OWN]))]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [heavy, light, own] = [run.replies[0]!, run.replies[1]!, run.replies[2]!];
    const failures = [
      ...refusalFailures(heavy, 'the ball at 3.48'), ...warningFailures(heavy, BALL, sameRatio(HEAVY, 870), 'the ball at 3.48'),
      ...refusalFailures(light, 'the ball at 0.000004'), ...warningFailures(light, BALL, sameRatio(LIGHT, 0.001), 'the ball at 0.000004'),
      ...refusalFailures(own, 'the ball at 0.004'), ...quietFailures(own, 'the ball at its own 0.004'),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[2]} a planted check that reads inertia only for being above 0 raises nothing for the ball at 3.48 or 0.000004 and fails the same judge`, () => {
    const run = ask([check(ballOnSlopeWorld([HEAVY, HEAVY, HEAVY])), check(ballOnSlopeWorld([LIGHT, LIGHT, LIGHT]))], ABOVE_ZERO_ONLY);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [heavy, light] = [run.replies[0]!, run.replies[1]!];
    const failures = [...warningFailures(heavy, BALL, sameRatio(HEAVY, 870), 'heavy'), ...warningFailures(light, BALL, sameRatio(LIGHT, 0.001), 'light')];
    expect(failures.length, `the judge that passes the real check finds nothing wrong with ${ABOVE_ZERO_ONLY}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
