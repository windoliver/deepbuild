import { describe, expect, it } from 'vitest';
import { AC, RISE, SKIPS_CONTROLLER, TIMEOUT, caughtNaming, climbFailures, fallFailures, flightOf, hoverFailures, prebuild, wallFailures } from './helpers.ts';

prebuild();

const ID = AC[5];

describe(`${ID} character bodies with fly`, () => {
  it(`${ID} one hovers within 1 mm for 5 s under 9.81, one rises 2.453 m in 1 s from the ground under 14.715, within 2%, one falls and reads grounded under 0 as a body without fly does, and one flying at 10 m/s stops at the wall, never inside it`, () => {
    expect(RISE.toFixed(4), 'the issue\'s ½ × 4.905 × t², 2.453 m').toBe('2.4525');
    const f = flightOf();
    expect([...hoverFailures(f), ...climbFailures(f), ...fallFailures(f), ...wallFailures(f)], 'the hover, the climb, the fall and the wall').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted flight that moves the capsule without the controller (${SKIPS_CONTROLLER}) passes into the wall and fails, naming the shape`, () => {
    caughtNaming(wallFailures(flightOf(SKIPS_CONTROLLER)), /^cliff: flyer's capsule is .* m inside the shape cliff at step \d+/, SKIPS_CONTROLLER);
  }, TIMEOUT);
});
