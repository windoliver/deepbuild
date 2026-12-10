import { describe, expect, it } from 'vitest';
import { AC, PLANTED, TENSOR, TIMEOUT, body, expectedSpin, prebuild, spinAfterOneStep, spinFailures, toDegrees } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];
const want = expectedSpin();

describe(`${ID} a body carrying the full tensor turns across axes under a torque about X`, () => {
  it(`${ID} a 1 kg body with inertia ${JSON.stringify(TENSOR)} under (1, 0, 0) N·m for one step at 120 Hz turns at (0.4583, 0.3750, 0) rad/s, (26.26, 21.49, 0) °/s, within 1%`, () => {
    expect(want.map((x) => +x.toFixed(4))).toEqual([0.4583, 0.375, 0]);
    expect(toDegrees(want).map((x) => +x.toFixed(2))).toEqual([26.26, 21.49, 0]);
    const { problem, spin } = spinAfterOneStep(body(TENSOR));
    expect(problem).toBe('');
    const failures = spinFailures(spin, want, 0.01);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: ${PLANTED}) a backend that drops the off-diagonal entries reads ω_y = 0 and fails, naming ω_y`, () => {
    const { problem, spin } = spinAfterOneStep(body(TENSOR), PLANTED);
    expect(problem).toBe('');
    expect(Math.abs(spin[1]!)).toBeLessThanOrEqual(1e-4);
    const failures = spinFailures(spin, want, 0.01);
    expect(failures.some((f) => f.includes('ω_y')), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
