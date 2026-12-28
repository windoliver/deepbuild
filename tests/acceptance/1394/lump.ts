import type { Grid } from './fixtures.ts';
import { seeded, unit } from './reference.ts';
import type { V3 } from './helpers.ts';

export const DIMS: V3 = [16, 12, 8];
export const SIZE: V3 = [2, 1.5, 1];
export const SIGMA = 1.6;
export const ORIGIN: V3 = [-1.4, -0.5, -0.7];
export const DIR: V3 = unit([2.4, 0.9, 1.1]);

export function lumpGrid(): Grid {
  const next = seeded(1394);
  return { dims: DIMS, values: Float32Array.from({ length: DIMS[0] * DIMS[1] * DIMS[2] }, () => { const u = next(); return u < 0.03 ? 2 + u * 20 : 0.05 + 0.6 * u; }) };
}
