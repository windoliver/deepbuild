import { describe, expect, it } from 'vitest';
import {
  AC, HINGE_TARGET, RIG_JOINTS, SLIDER_TARGET, TIMEOUT, bakeCall, jointVelocityOutputs, physics, prebuild, rigWorld, settledFailures, stepAt,
  type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[2];
const SETTLED = stepAt(0.5);
const END = stepAt(2);

function rigFailures(planted?: Planted): string[] {
  const [reply] = physics([bakeCall(rigWorld(jointVelocityOutputs()), END)], planted);
  return [
    ...settledFailures(reply!, `${RIG_JOINTS.separate}_speed`, HINGE_TARGET, 'deg/s', SETTLED, END),
    ...settledFailures(reply!, `${RIG_JOINTS.articulated}_speed`, HINGE_TARGET, 'deg/s', SETTLED, END),
    ...settledFailures(reply!, `${RIG_JOINTS.slider}_speed`, SLIDER_TARGET, 'm/s', SETTLED, END),
  ];
}

const namesEvery = (failures: string[]): boolean => Object.values(RIG_JOINTS).every((j) => failures.some((f) => f.startsWith(`${j}_speed: joint_velocity at step`)));

describe(`${ID} joint_velocity reads a driven hinge's and slider's speed`, () => {
  it(`${ID} a separate and an articulated hinge driven at 90 deg/s read joint_velocity 90 deg/s within 1%, and a slider driven at 1.5 m/s reads 1.5 m/s within 1%, at every step from 0.5 s to 2 s`, () => {
    const failures = rigFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: joint_velocity_reads_coordinate) a backend returning joint_coordinate for joint_velocity fails on every joint`, () => {
    const failures = rigFailures('joint_velocity_reads_coordinate');
    expect(namesEvery(failures), failures.join('\n')).toBe(true);
  }, TIMEOUT);

  it(`${ID} (planted: joint_velocity_reads_zero) a backend returning 0 for joint_velocity fails on every joint`, () => {
    const failures = rigFailures('joint_velocity_reads_zero');
    expect(namesEvery(failures), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
