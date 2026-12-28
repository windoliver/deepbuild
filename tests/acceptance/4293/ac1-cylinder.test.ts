import { describe, expect, test } from 'vitest';
import { ABOVE_ZERO_ONLY, AC, BODY, TIMEOUT, ask, check, cylinder, oneBodyWorld, prebuild, quietFailures, refusalFailures, warningFailures, type Expected } from './helpers.ts';

prebuild(['shipped']);

const WRITTEN = 0.001;
const CYLINDER_WRITTEN = oneBodyWorld(cylinder(0.02, 0.005), 0.005, [WRITTEN, WRITTEN, WRITTEN]);
const EXPECTED: Expected[] = [
  { axis: 'x', written: WRITTEN, shapes: 5.42e-7, ratio: 1846 },
  { axis: 'y', written: WRITTEN, shapes: 1.0e-6, ratio: 1000 },
  { axis: 'z', written: WRITTEN, shapes: 5.42e-7, ratio: 1846 },
];

describe(`${AC[1]} a 5 g cylinder written with three moments of 0.001 raises physics.inertia_scale on each axis`, () => {
  test(`${AC[1]} the cylinder of radius 20 mm and height 10 mm raises three warnings naming the body and each axis, with shapes' moments 1.00e-6 about its own axis and 5.42e-7 about the others, ratios 1,000 and 1,846 within 1%`, () => {
    const run = ask([check(CYLINDER_WRITTEN)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const reply = run.replies[0]!;
    const failures = [...refusalFailures(reply, 'the cylinder'), ...warningFailures(reply, BODY, EXPECTED, 'the cylinder')];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} a planted check that reads inertia only for being above 0 raises nothing for the cylinder and fails the same judge`, () => {
    const run = ask([check(CYLINDER_WRITTEN)], ABOVE_ZERO_ONLY);
    expect(run.problem, `${run.what} answers`).toBe('');
    const reply = run.replies[0]!;
    expect(quietFailures(reply, `the cylinder under ${ABOVE_ZERO_ONLY}`)).toEqual([]);
    const failures = warningFailures(reply, BODY, EXPECTED, `the cylinder under ${ABOVE_ZERO_ONLY}`);
    expect(failures.length, `the judge that passes the real check finds nothing wrong with ${ABOVE_ZERO_ONLY}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
