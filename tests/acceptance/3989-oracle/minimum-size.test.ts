import { describe, expect, it } from 'vitest';
import { AC, layoutDoc, sizesOf, solveAll, useBins } from './helpers.ts';

const bin = useBins('deep-layout');

describe('Patch margins drive minimum size', () => {
  it(`${AC[1]} margins 10, 20, 30, 40 lay out a nine_patch@1 with box [0, 0, 0, 0] at 40 × 60, and at 10 × 60 once right is 0, the row frame hugging it the same`, () => {
    const [before, after] = solveAll(bin('deep-layout'), [
      layoutDoc('margins-10-20-30-40', { left: 10, top: 20, right: 30, bottom: 40 }),
      layoutDoc('margins-10-20-0-40', { left: 10, top: 20, right: 0, bottom: 40 }),
    ], 'right 30, then right 0');
    expect(sizesOf(before!), 'margins 10, 20, 30, 40: the minimum size (left + right, top + bottom) is (40, 60)').toEqual({ patch: [40, 60], frame: [40, 60] });
    expect(sizesOf(after!), 'right set to 0: the minimum size is (10, 60)').toEqual({ patch: [10, 60], frame: [10, 60] });
  });
});
