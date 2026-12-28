// #4756.2e05ae8e: on the counting build (--features test-count-calls), a 2D world's all-collider lookup is counted when the
// world is built and never by a step: one process bakes the same 2D world for 60 steps and for 480, and `backend_calls`
// counts `uses` once per build the same for both, while it counts the 420 extra steps. A planted step that rebuilds the lookup
// each step is caught by the same count.
import { describe, expect, it } from 'vitest';
import { COUNTING, CRITERIA, SHORT, STEPS, TIMEOUT, bin, lookupFailures, measure, prebuild } from './helpers.ts';

prebuild(COUNTING);

const ID = CRITERIA[2];

describe(`${ID} the 2D step builds no all-collider lookup`, () => {
  it(`${ID} calls.uses counts the lookup at build only: at least once per bake, and as often for ${STEPS} steps as for ${SHORT}`, () => {
    const failures = lookupFailures(measure(bin(COUNTING)));
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted step that rebuilds the lookup every step is caught: calls.uses grows with the steps`, () => {
    const failures = lookupFailures(measure(bin(COUNTING), 'flat_lookup_per_step'));
    expect(failures.length, 'the count finds flat_lookup_per_step').toBeGreaterThan(0);
    expect(failures.join('\n'), 'it names the lookups built per step').toContain('per step');
  }, TIMEOUT);
});
