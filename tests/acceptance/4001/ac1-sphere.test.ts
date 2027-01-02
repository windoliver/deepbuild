import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, useDir, useGpu } from './helpers.ts';
import { RAYS, togetherOf, trackSphere } from './sphere.ts';

const gpu = useGpu();
const dir = useDir();
const MOST_ERROR_OF_A_SHARE = 0.5 / Math.sqrt(RAYS);

describe(`${AC[1]} tracking through a 256^3 sparse sphere`, () => {
  it(`${AC[1]} 1e6 rays spread over the grid hold the analytic transmittance within 3 standard errors on at most a quarter of dense tracking's density lookups`, () => {
    const { ahead, back } = trackSphere(gpu(), dir()); const all = togetherOf(ahead, back);
    const said = `${all.mean} ± ${all.se} over ${RAYS} rays against ${all.reference}; ${all.lookups} lookups against ${all.denseLookups} expected of dense tracking`;
    console.log(`${AC[1]} ${said}`);
    expect(all.se, `${said}: a tracked mean carries a standard error`).toBeGreaterThan(0);
    expect(all.se, `${said}: the standard error of a share from 0 to 1 over 1e6 rays`).toBeLessThanOrEqual(MOST_ERROR_OF_A_SHARE);
    expect(Math.abs(all.mean - all.reference), said).toBeLessThanOrEqual(3 * all.se);
    expect(all.lookups, `${said}: each ray the sphere stops looked its density up at least once`).toBeGreaterThanOrEqual(0.99 * all.leastLookups);
    expect(all.lookups * 4, said).toBeLessThanOrEqual(all.denseLookups);
  }, TIMEOUT);
});
