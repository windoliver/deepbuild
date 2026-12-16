import { globe, mulberry32, png, texturedGlb, toSrgb8, type Rgba } from './fixtures.ts';

const SIZE = 256;
const TINT = [1, 0.93, 0.82] as const;
const TINT_Y = 0.2126 * TINT[0] + 0.7152 * TINT[1] + 0.0722 * TINT[2];
const SPHERE = globe(0.5, 32, 64);

const oneHue = (luminance: number): Rgba => [...TINT.map((t) => toSrgb8(luminance * t / TINT_Y)), 255] as Rgba;
const upOf = (y: number): number => Math.cos(Math.PI * (y + 0.5) / SIZE);

function sphereGlb(texture: string, pixel: (x: number, y: number) => Rgba): Buffer {
  return texturedGlb({ mesh: 'sphere', texture, ...SPHERE, image: png(SIZE, SIZE, pixel) });
}

function paintedNoise(): (x: number, y: number) => number {
  const random = mulberry32(125006);
  const [cols, rows] = [16, 8];
  const cells = Array.from({ length: cols * rows }, () => random() * 2 - 1);
  const cell = (c: number, r: number): number => cells[Math.min(rows - 1, Math.max(0, r)) * cols + (((c % cols) + cols) % cols)]!;
  return (x, y) => {
    const fx = (x + 0.5) / SIZE * cols - 0.5, fy = (y + 0.5) / SIZE * rows - 0.5;
    const c = Math.floor(fx), r = Math.floor(fy), tx = fx - c, ty = fy - r;
    return (cell(c, r) * (1 - tx) + cell(c + 1, r) * tx) * (1 - ty) + (cell(c, r + 1) * (1 - tx) + cell(c + 1, r + 1) * tx) * ty;
  };
}

export const LIT = sphereGlb('lit_sphere_base', (_x, y) => oneHue(0.2 + 0.3 * (1 + upOf(y))));
export const FLAT = sphereGlb('flat_base', () => oneHue(0.5));
const noise = paintedNoise();
export const NOISE = sphereGlb('noise_base', (x, y) => oneHue(0.5 + 0.25 * noise(x, y)));
export const CAP = sphereGlb('cap_gills_base', (_x, y) => (y < SIZE / 2 ? [200, 40, 40, 255] : [235, 230, 220, 255]));
