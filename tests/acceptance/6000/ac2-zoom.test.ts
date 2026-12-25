import { describe, expect, it } from 'vitest';
import { HELD, look, room } from './fixtures.ts';
import type { Size } from './geometry.ts';
import { AC, failsNaming, none, requireMetal, runGpu, shotsOf, drawing, useBin, useDir } from './helpers.ts';
import { acrossAtFarEnd, movedPixels } from './judges.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const size: Size = [960, 720];
const WIDE = room({ as: 'held', fov: 90, size });
const ZOOMED = room({ as: 'held', fov: 30, size });

describe(`${AC[2]} a held box while the camera zooms`, () => {
  it(`${AC[2]} the box has the same object-ID pixels through a camera at 90° and at 30°, while the scene behind it grows`, () => {
    requireMetal();
    const out = dir();
    const { wide, zoomed } = shotsOf(out, { wide: drawing(out, WIDE, look()), zoomed: drawing(out, ZOOMED, look()) }, (calls) => runGpu(gpu(), out, calls));
    expect(zoomed.count('ground'), 'the ground fills another part of the frame at 30° than at 90°, so the zoom is one').not.toBe(wide.count('ground'));
    none(movedPixels(zoomed, wide, HELD, 'zoomed to 30°', 'at 90°'), 'the held box through the zoom');
  });

  it(`${AC[2]} a planted renderer that draws the box through the camera's own projection grows it 3.73 times across, naming the box`, () => {
    requireMetal();
    const out = dir();
    const { wide, zoomed } = shotsOf(out, { wide: drawing(out, WIDE, look()), zoomed: drawing(out, ZOOMED, look()) }, (calls) => runGpu(gpu(), out, calls, 'held_draws_through_camera_fov'));
    failsNaming(movedPixels(zoomed, wide, HELD, 'zoomed to 30°', 'at 90°'), HELD, "a renderer that draws the box through the camera's own projection");
    const grown = acrossAtFarEnd(zoomed, HELD) / acrossAtFarEnd(wide, HELD);
    expect(Math.abs(grown - Math.tan(Math.PI / 4) / Math.tan(Math.PI / 12)), `the planted box grows ${grown.toFixed(2)} times across, about 3.73`).toBeLessThan(0.25);
  });
});
