import { describe, expect, it } from 'vitest';
import { AC, LOAD, RATE, SPIN, TIMEOUT, caught, none, prebuild, settledFailures } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[2];
const WANT = 20 * (1 - LOAD / 2);

describe(`${ID} under a load of 0.981 N·m the flywheel settles at 20 × (1 − 0.981 ÷ 2) = 10.190 rad/s`, () => {
  it(`${ID} the loaded flywheel reads 10.190 rad/s within 1% at 30 s`, () => {
    none(settledFailures(LOAD, WANT, RATE), 'the loaded flywheel settles where the motor torque meets the load');
  }, TIMEOUT);

  it(`${ID} (planted: motor_cap_held_at_stall) a module that holds the cap at stall reads 20 rad/s and fails, naming the output and both values`, () => {
    const failures = settledFailures(LOAD, WANT, RATE, { planted: 'motor_cap_held_at_stall' });
    caught(failures, 'motor_cap_held_at_stall, judged on the loaded flywheel');
    const text = failures.join('\n');
    const read = new RegExp(`output ${SPIN} reads (-?[\\d.e+-]+) rad/s, not 10\\.19 rad/s`).exec(text);
    expect(read, text).not.toBeNull();
    expect(Math.abs(Number(read![1]) - 20), `the twin reads 20 rad/s within 1%: ${text}`).toBeLessThanOrEqual(0.2);
  }, TIMEOUT);
});
