import { describe, it } from 'vitest';
import { AC, OVER_LAMP_POWER, TIMEOUT, boxFluxFailures, failsNaming, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[4]} the planted integrator fails the criterion it breaks`, () => {
  it(`${AC[4]} planted manifold_without_naive_suppression fails criterion 2, the closed box's flux exceeding the lamp power`, () => {
    failsNaming(boxFluxFailures(gpu(), dir(), 'manifold_without_naive_suppression'), OVER_LAMP_POWER, 'an integrator that adds manifold caustics and keeps the naive light hits');
  }, TIMEOUT);
});
