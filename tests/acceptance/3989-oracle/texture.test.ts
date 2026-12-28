import { describe, it } from 'vitest';
import { AC, GRID, OTHER, clean, drawFailures, useBins, useDir } from './helpers.ts';

const bin = useBins('deep-gpu');
const dir = useDir();

describe('Set/get texture', () => {
  it(`${AC[2]} two documents naming two different 64 × 64 images each draw the image their asset names, by Vello CPU and by the GPU layer`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), [
      { name: 'texture a', patch: { texture: GRID } },
      { name: 'texture b', patch: { texture: OTHER } },
    ], 'the asset set'), 'the asset set');
  });
});
