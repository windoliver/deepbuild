import { describe, expect, it } from 'vitest';
import { CRITERIA, TIMEOUT, countingBin, perStepCalls, prebuildCounting } from './helpers.ts';

prebuildCounting();

const ID = CRITERIA[2];

describe(`${ID} gather() builds no lookup of all colliders per step`, () => {
  it(`${ID} the all-collider lookup is built when the world is built and never again in a step`, () => {
    const per = perStepCalls(countingBin());
    expect(per.steps, 'the second bake runs 120 more steps than the first').toBe(1);
    expect(per.usesTotal, 'backend_calls counts each build of the all-collider lookup as `uses`').not.toBeNull();
    expect(per.usesTotal!, 'the lookup is built at least once, with the world').toBeGreaterThan(0);
    expect(per.uses, 'all-collider lookups built per step').toBe(0);
  }, TIMEOUT);

  it(`${ID} the planted occurrences_rebuild_uses builds it every step and is caught`, () => {
    const per = perStepCalls(countingBin(), 'occurrences_rebuild_uses');
    expect(per.uses, 'all-collider lookups the planted wrapper builds per step').toBeGreaterThanOrEqual(1);
  }, TIMEOUT);
});
