import { describe, expect, it } from 'vitest';
import { AC, FALLER, MASS, ONE_SECOND, PLANTED, START_Y, TIMEOUT, bakeWorld, fallFailures, prebuild, stateAt, world2d } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];
const world = world2d({ mass: MASS });

describe(`${ID} a 2D dynamic body with shapes [] and mass 2.0 keeps its written mass`, () => {
  it(`${ID} at 120 Hz it falls from y = 10 m to 5.095 m within 1% at 1 s`, () => {
    const b = bakeWorld(world, ONE_SECOND);
    expect(b.problem).toBe('');
    const failures = fallFailures(b, FALLER);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: ${PLANTED}) a backend that builds a shapeless 2D body at 0 kg leaves it at y = 10 m and fails, naming ${FALLER}`, () => {
    const b = bakeWorld(world, ONE_SECOND, PLANTED);
    expect(b.problem).toBe('');
    expect(Math.abs((stateAt(b, FALLER, ONE_SECOND)?.pos[1] ?? NaN) - START_Y)).toBeLessThanOrEqual(1e-4);
    const failures = fallFailures(b, FALLER);
    expect(failures.some((f) => f.startsWith(`${FALLER}: `)), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
