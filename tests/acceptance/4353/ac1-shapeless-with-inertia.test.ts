import { describe, expect, it } from 'vitest';
import { AC, FALLER, INERTIA, MASS, ONE_SECOND, PLANTED, SPINNER, START_Y, TIMEOUT, bakeWorld, fallFailures, massFailures, prebuild, spinFailures, stateAt, world3d } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];
const world = world3d({ mass: MASS, inertia: [INERTIA, INERTIA, INERTIA] });

describe(`${ID} a 3D dynamic body with shapes [], mass 2.0 and inertia [0.5, 0.5, 0.5] keeps its written mass`, () => {
  it(`${ID} at 120 Hz and 4 substeps under gravity -9.81 it reads mass 2.0 kg, falls from y = 10 m to 5.095 m within 1% at 1 s, and under a 1 N·m torque about X turns at 2.0 rad/s within 1% at 1 s`, () => {
    const b = bakeWorld(world, ONE_SECOND);
    expect(b.problem).toBe('');
    const failures = [...massFailures(b, FALLER), ...fallFailures(b, FALLER), ...spinFailures(b, SPINNER)];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: ${PLANTED}) a backend that builds a shapeless body at 0 kg leaves it at y = 10 m and fails, naming ${FALLER}`, () => {
    const b = bakeWorld(world, ONE_SECOND, PLANTED);
    expect(b.problem).toBe('');
    expect(Math.abs((stateAt(b, FALLER, ONE_SECOND)?.pos[1] ?? NaN) - START_Y)).toBeLessThanOrEqual(1e-4);
    const failures = [...massFailures(b, FALLER), ...fallFailures(b, FALLER)];
    expect(failures.length, failures.join('\n')).toBe(2);
    expect(failures.every((f) => f.startsWith(`${FALLER}: `)), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
