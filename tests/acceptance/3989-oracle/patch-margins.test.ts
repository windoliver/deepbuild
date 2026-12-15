import { describe, it } from 'vitest';
import { AC, GRID, clean, drawFailures, useBins, useDir } from './helpers.ts';

const bin = useBins('deep-gpu');
const dir = useDir();

describe('Patch margins', () => {
  it(`${AC[2]} each side set independently, 5, 10, 15 and 20, draws corner rects 5 × 10, 15 × 10, 5 × 20 and 15 × 20 holding the source corners 1:1`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), [
      { name: 'margins 5, 10, 15, 20', patch: { texture: GRID, margins: { left: 5, top: 10, right: 15, bottom: 20 } } },
    ], 'each side set independently'), 'each side set independently');
  });

  it(`${AC[2]} left 7 then 42 with right 9 draws the left 7 then 42 columns 1:1, the right 9 columns 1:1 both times, and no top or bottom rows`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), [
      { name: 'left 7, right 9', patch: { texture: GRID, margins: { left: 7, right: 9 } } },
      { name: 'left 42, right 9', patch: { texture: GRID, margins: { left: 42, right: 9 } } },
    ], 'updating one side'), 'updating one side');
  });
});
