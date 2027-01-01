import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, useDir, useGpu } from './helpers.ts';
import { trackSphere } from './sphere.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[4]} the stepper visits every voxel in both directions`, () => {
  it(`${AC[4]} lines crossed along negative directions let through what they let through along positive ones, within 3 standard errors`, () => {
    const { ahead, back } = trackSphere(gpu(), dir());
    const said = `${back.mean} ± ${back.se} along negative directions against ${ahead.mean} ± ${ahead.se} along positive ones, both ${back.reference} by the reference`;
    console.log(`${AC[4]} ${said}`);
    expect(Math.min(ahead.se, back.se), `${said}: each tracked mean carries a standard error`).toBeGreaterThan(0);
    expect(Math.abs(back.mean - ahead.mean), said).toBeLessThanOrEqual(3 * Math.hypot(ahead.se, back.se));
    expect(Math.abs(back.mean - back.reference), said).toBeLessThanOrEqual(3 * back.se);
  }, TIMEOUT);
});
