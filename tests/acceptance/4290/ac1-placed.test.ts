import { describe, expect, it } from 'vitest';
import { AC, DEG_TOLERANCE, RIGHT, TIMEOUT, failuresName, fixtureBytes, mustConvert, placedJointFailures, planted, prebuild, stillBake } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];
const FILE = 'hinge.urdf';
const JOINT = 'elbow';
const AT = -4.0;

describe(`${ID} a revolute joint whose range leaves out 0 starts at the end of its range nearest 0`, () => {
  it(`${ID} the two-link file with lower -3.0718 and upper -0.0698 reads ${JOINT}'s joint_coordinate at step 0 as -4.00° within 0.01°, and the report's placed holds one row naming ${JOINT} at -4.00`, () => {
    expect(fixtureBytes(FILE).toString('utf8')).toContain('<limit lower="-3.0718" upper="-0.0698"');
    const c = mustConvert(RIGHT, fixtureBytes(FILE));
    const failures = placedJointFailures(c, stillBake(c.world), JOINT, AT, DEG_TOLERANCE, '°');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: places_joint_at_zero) a converter that places the joint at 0 reads 0° and fails, naming ${JOINT}`, () => {
    const c = mustConvert(planted('places_joint_at_zero'), fixtureBytes(FILE));
    const baked = stillBake(c.world);
    expect(Math.abs(baked.start[JOINT] ?? NaN), `${JOINT} reads 0° at step 0`).toBeLessThanOrEqual(DEG_TOLERANCE);
    const failures = placedJointFailures(c, baked, JOINT, AT, DEG_TOLERANCE, '°');
    expect(failuresName(failures, JOINT), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
