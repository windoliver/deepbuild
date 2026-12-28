import fc from 'fast-check';
import { expect, it } from 'vitest';
import { chanceOf } from '../meshgen/tool/pixel.mjs';

const near = (x: number, source: number, cells: number): boolean => {
  const block = source / cells;
  const off = x - Math.round(x / block) * block;
  return 4 * Math.abs(off) <= block;
};

const counted = (width: number, height: number, [cx, cy]: [number, number]): number => {
  let lined = 0;
  for (let x = 1; x < width; x++) if (near(x, width, cx)) lined += height;
  for (let y = 1; y < height; y++) if (near(y, height, cy)) lined += width;
  return lined / ((width - 1) * height + (height - 1) * width);
};

it('chance is the share of places between pixels, on both axes, within a quarter block of a grid line, one exactly a quarter away counting', () => {
  const size = fc.tuple(fc.integer({ min: 1, max: 64 }), fc.integer({ min: 1, max: 16 }), fc.integer({ min: 1, max: 64 }), fc.integer({ min: 1, max: 16 }));
  fc.assert(fc.property(size, ([cx, kx, cy, ky]) => {
    const [width, height] = [cx * kx, cy * ky];
    fc.pre(width * height > 1);
    expect(chanceOf(width, height, [cx, cy])).toBeCloseTo(counted(width, height, [cx, cy]), 12);
  }), { numRuns: 400 });
});

it('chance on a 1,024 px result reads the issue\'s shares for 16, 8 and 4 px blocks', () => {
  expect([64, 128, 256].map((cells) => chanceOf(1024, 1024, [cells, cells]))).toEqual([575 / 1023, 639 / 1023, 767 / 1023]);
  expect(chanceOf(1024, 1024, [64, 64])).toBeCloseTo(0.5625, 3);
});
