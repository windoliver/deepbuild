import { describe, expect, it } from 'vitest';
import {
  AC, AT_TAU, NO_LOAD, NO_LOAD_SPEED, SETTLED, SPIN_UP, STALL_AS_CAP, TAU, TIMEOUT, ask, bake, ballWorld, caught, named, none, prebuild, readOf,
  spinUpFailures, stallMotor,
} from './helpers.ts';

prebuild(['release', 'test']);

const ID = AC[1];

describe(`${ID} a 5 kg ball of radius 0.2 m turned by a motor of stall_torque 0.8 N·m toward 1,200°/s spins up along its line`, () => {
  it(`${ID} with no gravity it turns at 63.2% of 1,200°/s within 1% after 2.094 s and within 1% of 1,200°/s after 12 s`, () => {
    const reply = ask([bake(ballWorld(stallMotor()), SETTLED)])[0]!;
    const s = spinUpFailures(reply, SPIN_UP, NO_LOAD_SPEED, TAU, SETTLED, 'the ball turned by its stall motor');
    none(s.failures, `the ball reads ${AT_TAU}°/s at ${TAU} s and ${NO_LOAD}°/s at ${SETTLED} s`);
  }, TIMEOUT);

  it(`${ID} (planted: ${STALL_AS_CAP}) a backend that runs it as today's motor capped at 0.8 N·m reaches 1,200°/s by 2.1 s and fails, naming the fixture and the speed`, () => {
    const reply = ask([bake(ballWorld(stallMotor()), SETTLED)], { backend: STALL_AS_CAP })[0]!;
    const s = spinUpFailures(reply, SPIN_UP, NO_LOAD_SPEED, TAU, SETTLED, `the ball on ${STALL_AS_CAP}`);
    caught(s.failures, `${STALL_AS_CAP}, judged on the ball`);
    named(s.failures, [SPIN_UP.name], `${STALL_AS_CAP}'s failure`);
    const read = readOf(s.failures, SPIN_UP.name);
    expect(read, `the failure names the speed: ${s.failures.join('; ')}`).not.toBeNull();
    expect(Math.abs(read! - NO_LOAD), `${STALL_AS_CAP} reads within 3% of ${NO_LOAD}°/s at ${TAU} s: ${s.failures.join('; ')}`).toBeLessThanOrEqual(0.03 * NO_LOAD);
  }, TIMEOUT);
});
