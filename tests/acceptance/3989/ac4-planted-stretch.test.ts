import { describe, it } from 'vitest';
import { AC, PLANT, TIMEOUT, cornerMisses, drawnPlate, failsNaming, requireMetal, useBuilt, useDir } from './helpers.ts';

const gpu = useBuilt('deep-gpu');
const dir = useDir();

describe(`${AC[4]} a renderer that stretches the whole image over the box fails criterion 2's corner comparison`, () => {
  it(`${AC[4]} under deep-gpu run --planted ${PLANT} a drawn corner pixel differs from its source corner pixel`, () => {
    requireMetal();
    const drawn = drawnPlate(gpu(), dir(), PLANT);
    const misses = [...cornerMisses(drawn.vello_cpu.image, 'Vello CPU'), ...cornerMisses(drawn.gpu_layer.image, 'the GPU layer')];
    failsNaming(misses.filter((m) => m.got[3] === 255).map((m) => m.what), 'corner: pixel', `the plate under --planted ${PLANT}, its opaque corner pixels against the source's`);
  }, TIMEOUT);
});
