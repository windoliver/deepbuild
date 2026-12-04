import { describe, expect, it } from 'vitest';
import { AC, BACK_LOAD, RATE, TIMEOUT, bakeFor, caught, flywheelWorld, none, pairMotor, physics, prebuild, settledFailures, spinOf } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const WANT = 20 * (1 - BACK_LOAD / 2);

describe(`${ID} under 2.5 N·m, more than its stall, the flywheel is driven backwards to −5.000 rad/s`, () => {
  it(`${ID} the flywheel under 2.5 N·m reads −5.000 rad/s within 1% at 30 s`, () => {
    none(settledFailures(BACK_LOAD, WANT, RATE), 'the back-driven flywheel settles where the motor torque, past stall, meets the load');
  }, TIMEOUT);

  it(`${ID} (planted: motor_cap_never_past_stall) a module that never lets the cap pass stall reads a wheel that keeps gaining speed backwards and fails`, () => {
    const planted = 'motor_cap_never_past_stall' as const;
    caught(settledFailures(BACK_LOAD, WANT, RATE, { planted }), `${planted}, judged on the back-driven flywheel`);
    const world = flywheelWorld({ motor: pairMotor(), load: BACK_LOAD });
    const s = spinOf(physics([bakeFor(world, 30.1)], { planted })[0]!, world, 30.1, `${planted}: the back-driven flywheel`);
    const [at20, at30] = [s.at(20), s.at(30)];
    expect(at30 < at20 && at30 < WANT * 1.01, `the twin's wheel keeps gaining speed backwards: ${at20} rad/s at 20 s, ${at30} rad/s at 30 s`).toBe(true);
  }, TIMEOUT);
});
