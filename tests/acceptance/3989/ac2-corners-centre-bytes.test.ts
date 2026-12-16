import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, centreMisses, cornerMisses, drawnPlate, none, requireMetal, useBuilt, useDir } from './helpers.ts';

const gpu = useBuilt('deep-gpu');
const dir = useDir();

describe(`${AC[2]} a nine_patch@1 drawn at 320 × 180 from a 64 × 64 texture by Vello CPU and by the GPU layer`, () => {
  it(`${AC[2]} each corner rect holds its source corner's pixels 1:1, every centre pixel reads alpha 0 with draw_center false, and the two PNGs are the same bytes`, () => {
    requireMetal();
    const drawn = drawnPlate(gpu(), dir());
    none([
      ...cornerMisses(drawn.vello_cpu.image, 'Vello CPU').map((m) => m.what),
      ...cornerMisses(drawn.gpu_layer.image, 'the GPU layer').map((m) => m.what),
    ], 'the four corner rects of the 320 × 180 plate against the four corner rects of the 64 × 64 source');
    none([
      ...centreMisses(drawn.vello_cpu.image, 'Vello CPU'),
      ...centreMisses(drawn.gpu_layer.image, 'the GPU layer'),
    ], 'the centre rect of the plate with draw_center false');
    expect(drawn.vello_cpu.bytes.equals(drawn.gpu_layer.bytes), `Vello CPU's PNG (${drawn.vello_cpu.bytes.length} bytes) and the GPU layer's (${drawn.gpu_layer.bytes.length} bytes) are the same bytes`).toBe(true);
  }, TIMEOUT);
});
