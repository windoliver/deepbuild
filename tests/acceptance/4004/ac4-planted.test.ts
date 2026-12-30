import { describe, it } from 'vitest';
import { AC, OFF_CLOSED_FORM, TIMEOUT, failsNaming, slabAgainstClosedForm, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[4]} the planted solver fails the criterion it breaks`, () => {
  it(`${AC[4]} planted manifold_ignores_ior_ratio fails criterion 1 on the glass slab, its caustic vertex off the closed form`, () => {
    failsNaming(slabAgainstClosedForm(gpu(), dir(), 'manifold_ignores_ior_ratio'), OFF_CLOSED_FORM, 'a solver that ignores eta_i / eta_t');
  }, TIMEOUT);
});
