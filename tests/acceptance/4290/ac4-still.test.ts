import { describe, expect, it } from 'vitest';
import { AC, RIGHT, TIMEOUT, failuresName, fixtureBytes, mustConvert, planted, prebuild, stillBake, stillFailures } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];
const FILE = 'hinge.urdf';
const CHILD = 'upper';

describe(`${ID} the first criterion's world stands still with gravity off and no input`, () => {
  it(`${ID} baked for 2 s with gravity off and no input, no body of the two-link world moves more than 1 mm or turns more than 0.1°`, () => {
    const failures = stillFailures(stillBake(mustConvert(RIGHT, fixtureBytes(FILE)).world));
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: places_joint_at_zero) a converter that places the joint at 0 fails, naming ${CHILD} and how far it turned`, () => {
    const failures = stillFailures(stillBake(mustConvert(planted('places_joint_at_zero'), fixtureBytes(FILE)).world));
    expect(failuresName(failures, CHILD) && failures.some((f) => /^upper: it turns \d+(\.\d+)?° in 2 s$/.test(f)), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
