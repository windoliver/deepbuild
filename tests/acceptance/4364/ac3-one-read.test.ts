import { describe, expect, it } from 'vitest';
import { CRITERIA, TIMEOUT, countingBin, perStepCalls, prebuildCounting } from './helpers.ts';

prebuildCounting();

const ID = CRITERIA[3];

describe(`${ID} take() reads the backend at most once a step`, () => {
  it(`${ID} a bake with valued outputs and read body series calls Backend::read() at most once per step`, () => {
    const per = perStepCalls(countingBin());
    expect(per.steps, 'the second bake runs 120 more steps than the first').toBe(1);
    expect(per.read, 'Backend::read() calls per step').toBeLessThanOrEqual(1);
  }, TIMEOUT);

  it(`${ID} the planted take_reads_twice reads twice a step and is caught`, () => {
    const per = perStepCalls(countingBin(), 'take_reads_twice');
    expect(per.read, 'Backend::read() calls per step under the planted take').toBeGreaterThan(1);
  }, TIMEOUT);
});
