import { describe, expect, it } from 'vitest';
import { AC, GRID, bench, clean, drawFailures, expectPassed, expectRefused, layoutDoc, patchDoc, sizesOf, solveAll, useBins, useDir } from './helpers.ts';

const bin = useBins('deep-layout', 'deep-gpu', 'deep-canvas-render');
const dir = useDir();

describe('Default properties', () => {
  it(`${AC[1]} a nine_patch@1 given no margins and box [0, 0, 0, 0] lays out at 0 × 0 in a row frame that hugs it`, () => {
    const [boxes] = solveAll(bin('deep-layout'), [layoutDoc('defaults')], 'no margins');
    expect(sizesOf(boxes!), 'the minimum size with every margin at its default 0 is (0, 0)').toEqual({ patch: [0, 0], frame: [0, 0] });
  });

  it(`${AC[2]} given only asset and box, the whole 64 × 64 image draws as the centre, stretched over 320 × 180, by Vello CPU and by the GPU layer`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), [{ name: 'asset and box only', patch: { texture: GRID } }], 'the defaults'), 'the defaults');
  });

  it(`${AC[3]} given no region, the image's own 64 × 64 read from the store is the region: margins summing to 64 pass, 65 across or down is refused with ui.nine_patch_margins`, () => {
    const b = bench(dir(), [GRID]);
    const d = (margins: { left: number; top: number; right: number; bottom: number }) => patchDoc('defaults-check', b.assets[0]!, { margins });
    expectPassed(bin('deep-canvas-render'), b.store, d({ left: 30, top: 30, right: 34, bottom: 34 }), 'margins 30 + 34 across and down');
    expectRefused(bin('deep-canvas-render'), b.store, d({ left: 30, top: 30, right: 35, bottom: 34 }), 'margins 30 + 35 across');
    expectRefused(bin('deep-canvas-render'), b.store, d({ left: 30, top: 30, right: 34, bottom: 35 }), 'margins 30 + 35 down');
  });
});
