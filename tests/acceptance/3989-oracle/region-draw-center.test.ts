import { describe, it } from 'vitest';
import { AC, GRID, WIDE, bench, clean, drawFailures, expectPassed, expectRefused, patchDoc, useBins, useDir } from './helpers.ts';

const bin = useBins('deep-gpu', 'deep-canvas-render');
const dir = useDir();
const REGION: [number, number, number, number] = [8, 16, 32, 64];
const CRITERION = { left: 10, top: 20, right: 30, bottom: 40 };

describe('Region rect and draw center', () => {
  it(`${AC[2]} region [8, 16, 32, 64] of an 80 × 80 image draws that region alone, stretched over 320 × 180, by Vello CPU and by the GPU layer`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), [{ name: 'region 8, 16, 32, 64', patch: { texture: WIDE, region: REGION } }], 'the region'), 'the region');
  });

  it(`${AC[3]} region [8, 16, 32, 64] of an 80 × 80 image is what margins must fit: 32 across and 64 down pass, 33 across or 65 down is refused with ui.nine_patch_margins`, () => {
    const b = bench(dir(), [WIDE]);
    const d = (margins: { left: number; top: number; right: number; bottom: number }) => patchDoc('region-check', b.assets[0]!, { region: REGION, margins });
    expectPassed(bin('deep-canvas-render'), b.store, d({ left: 16, top: 32, right: 16, bottom: 32 }), 'margins 16 + 16 across, 32 + 32 down');
    expectRefused(bin('deep-canvas-render'), b.store, d({ left: 16, top: 32, right: 17, bottom: 32 }), 'margins 16 + 17 across');
    expectRefused(bin('deep-canvas-render'), b.store, d({ left: 16, top: 32, right: 16, bottom: 33 }), 'margins 32 + 33 down');
  });

  it(`${AC[2]} draw_center false then true: the centre rect reads alpha 0, then holds the stretched centre, the frame around it drawn both times`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), [
      { name: 'draw_center false', patch: { texture: GRID, margins: CRITERION, drawCenter: false } },
      { name: 'draw_center true', patch: { texture: GRID, margins: CRITERION, drawCenter: true } },
    ], 'draw center toggled'), 'draw center toggled');
  });
});
