import { describe, it } from 'vitest';
import { AC4, failsNaming, none, sphereFailures } from './helpers.ts';

describe(`${AC4} an OpenVDB density sphere converts to a dense grid`, () => {
  it(`${AC4} a sphere of radius 16 voxels converts with its count above 0.5 within 1% of 4/3·π·16³ and its centre within half a voxel of the grid transform's world position, and a planted convert that ignores the transform fails naming the grid`, () => {
    none(sphereFailures(), 'the density sphere');
    failsNaming(sphereFailures('vdb_ignores_transform'), [/^grid density: the centre of the voxels above 0\.5 is/], 'DEEP_479_PLANT=vdb_ignores_transform');
  }, 600_000);
});
