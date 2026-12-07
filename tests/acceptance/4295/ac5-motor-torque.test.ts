import { describe, it } from 'vitest';
import { AC, LOAD, MOTOR_READ, STALL, TIMEOUT, TORQUE, bakeFor, flywheelWorld, none, pairMotor, physics, prebuild, readingFailures, seriesOf } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[5];

describe(`${ID} an output reads the motor's own torque at each step`, () => {
  it(`${ID} the ${MOTOR_READ} of the loaded flywheel's motor reads 2 N·m after the first step and 0.981 N·m within 1% at 30 s, once settled`, () => {
    const world = flywheelWorld({ motor: pairMotor(), load: LOAD, torque: true });
    const seconds = 30;
    const steps = Math.round(seconds * Number(world['step_rate']));
    const torque = seriesOf(physics([bakeFor(world, seconds)])[0]!, TORQUE, steps, 'the loaded flywheel');
    none([
      ...readingFailures(TORQUE, 'the motor after the first step', torque[1]!, STALL, 0.01, 'N·m'),
      ...readingFailures(TORQUE, 'the motor at 30 s', torque[steps]!, LOAD, 0.01, 'N·m'),
    ], `${MOTOR_READ} reads the motor's own torque`);
  }, TIMEOUT);
});
