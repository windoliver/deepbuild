import { describe, expect, it } from 'vitest';
import { AC, RATE, SPIN, STALL, TIMEOUT, bakeFor, capMotor, flywheelWorld, none, physics, prebuild, readingFailures, spinOf, spinUpFailures } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];

describe(`${ID} a flywheel of 0.5 kg·m² whose hinge motor has stall 2 N·m and free_speed 20 rad/s spins up along 20 × (1 − e^(−t ÷ 5))`, () => {
  it(`${ID} with stall and free_speed it reads 12.642 rad/s at 5 s and 17.293 rad/s at 10 s, within 1%`, () => {
    none(spinUpFailures(RATE), 'the stall and free-speed motor spins the flywheel up along its curve');
  }, TIMEOUT);

  it(`${ID} the same motor written with a cap of 2 N·m reads 20 rad/s at 5 s within 1%, as on the merge base`, () => {
    const world = flywheelWorld({ motor: capMotor(STALL) });
    const reply = physics([bakeFor(world, 5.1)])[0]!;
    const s = spinOf(reply, world, 5.1, 'the capped flywheel');
    const failures = readingFailures(SPIN, 'the flywheel whose motor is capped at 2 N·m, at 5 s', s.at(5), 20, 0.01, 'rad/s');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
