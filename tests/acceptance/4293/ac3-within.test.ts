import { describe, expect, test } from 'vitest';
import { AC, BALL, TIMEOUT, ask, ballOnSlopeWorld, box, check, cylinder, oneBodyWorld, prebuild, quietFailures, refusalFailures } from './helpers.ts';

prebuild(['shipped']);

const SHELL = 0.00667;
const DISC = { radius: 0.1, halfHeight: 0.005, mass: 1 };
const height = 2 * DISC.halfHeight;
const RING = [DISC.mass * DISC.radius ** 2 / 2 + (DISC.mass * height ** 2) / 12, DISC.mass * DISC.radius ** 2, DISC.mass * DISC.radius ** 2 / 2 + (DISC.mass * height ** 2) / 12];
const BOX_OWN = [0.0433, 0.0333, 0.0167];

describe(`${AC[3]} a written inertia within ten times its shapes' either way raises nothing`, () => {
  test(`${AC[3]} the ball as a thin shell [0.00667, 0.00667, 0.00667], a disc written as a ring with twice its own moment about its axis, and a box written with its own three moments to 1% raise nothing`, () => {
    expect(SHELL / 0.004, 'the shell is 1.67 times the solid ball').toBeCloseTo(1.67, 2);
    expect(RING[1]! / (DISC.mass * DISC.radius ** 2 / 2), 'the ring is twice the disc about its axis').toBe(2);
    const run = ask([
      check(ballOnSlopeWorld([SHELL, SHELL, SHELL])),
      check(oneBodyWorld(cylinder(DISC.radius, DISC.halfHeight), DISC.mass, RING)),
      check(oneBodyWorld(box([0.1, 0.2, 0.3]), 1, BOX_OWN)),
    ]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [shell, ring, own] = [run.replies[0]!, run.replies[1]!, run.replies[2]!];
    const failures = [
      ...refusalFailures(shell, `the shell ${BALL}`), ...quietFailures(shell, `the ${BALL} as a thin shell`),
      ...refusalFailures(ring, 'the disc as a ring'), ...quietFailures(ring, 'the disc written as a ring'),
      ...refusalFailures(own, 'the box'), ...quietFailures(own, 'the box written with its own moments'),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
