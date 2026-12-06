import { expect, test } from 'vitest';
import { AC, fill, gpuLevels, loadReading, mipsOf, sizes } from './helpers.ts';

test(`${AC[1]} a 3x3 rgba16float compute texture with 1.0 on the five right and bottom border texels and 0.0 on the top-left 2x2: mips.wgsl's level 1 (1x1) reads 5/9 = 0.5556 within 1e-3 on every channel`, () => {
  const run = mipsOf({ format: 'rgba16float', w: 3, h: 3, texels: fill(3, 3, (x, y) => (x === 2 || y === 2 ? 1 : 0)) });
  const levels = gpuLevels(run);
  console.log(`${AC[1]}: GPU levels ${sizes(levels)}, level 1 ${JSON.stringify(levels[1]?.values)}; ${loadReading()}`);
  expect(sizes(levels)).toBe('3x3 1x1');
  const read = levels[1]!.values[0]!;
  for (const c of read) expect(Math.abs(c - 5 / 9), `level 1 reads ${c.toFixed(4)}, not 5/9 = 0.5556`).toBeLessThanOrEqual(1e-3);
}, 1_800_000);
