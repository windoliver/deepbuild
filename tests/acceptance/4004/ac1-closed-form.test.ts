import { describe, it } from 'vitest';
import { AC, TIMEOUT, none, slabAgainstClosedForm, sphereAgainstClosedForm, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[1]} the manifold solver finds the exact Snell-refracted caustic vertices`, () => {
  it(`${AC[1]} through a planar glass slab of IOR 1.5 every caustic vertex is within 1e-4 m of the closed form in at most 8 iterations`, () => {
    none(slabAgainstClosedForm(gpu(), dir()), 'the slab');
  }, TIMEOUT);

  it(`${AC[1]} through a solid sphere of IOR 1.5 every caustic vertex is within 1e-4 m of the exact Snell root in at most 8 iterations`, () => {
    none(sphereAgainstClosedForm(gpu(), dir()), 'the sphere');
  }, TIMEOUT);
});
