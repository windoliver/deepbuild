import { oklabToSrgb8, png, texturedGlb, type Rgba, type Vec3 } from './fixtures.ts';

const SIDE = 0.2;
const HEIGHT = SIDE * Math.sqrt(3) / 2;
const TEXELS_PER_M = 80;
const [W, H] = [256, 128];
const CHART_WIDTH = 0.7 * TEXELS_PER_M;
const CHART_HEIGHT = HEIGHT * TEXELS_PER_M;
const PADDING = 6;
const offset = (k: number): [number, number] => [8 + (k % 2) * 120, 8 + Math.floor(k / 2) * 48];
const bottom = (i: number): Vec3 => [SIDE * i, 0, 0];
const top = (i: number): Vec3 => [SIDE * i + SIDE / 2, HEIGHT, 0];

export const SEAMS: [Vec3, Vec3][] = [3, 6, 9].map((i) => [bottom(i), top(i)]);
export const GREY: Rgba = [128, 128, 128, 255];

const VIEW_HUES = [0, Math.PI, Math.PI / 2, 1.5 * Math.PI];
const viewColour = (k: number): Rgba => [...oklabToSrgb8([0.72, 0.09 * Math.cos(VIEW_HUES[k]!), 0.09 * Math.sin(VIEW_HUES[k]!)]), 255];
const blended = (x: number): Rgba => [...oklabToSrgb8([0.72, 0.07 * Math.cos(36 * x), 0.07 * Math.sin(36 * x)]), 255];

function geometry(): { positions: number[]; uvs: number[]; indices: number[] } {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let k = 0; k < 4; k++) {
    const [ox, oy] = offset(k);
    const base = positions.length / 3;
    const corners = [0, 1, 2, 3].flatMap((j) => [bottom(3 * k + j), top(3 * k + j)]);
    for (const p of corners) {
      positions.push(...p);
      uvs.push((ox + (p[0] - 0.6 * k) * TEXELS_PER_M) / W, (oy + p[1] * TEXELS_PER_M) / H);
    }
    for (let j = 0; j < 3; j++) {
      const [b0, t0, b1, t1] = [base + 2 * j, base + 2 * j + 1, base + 2 * j + 2, base + 2 * j + 3];
      indices.push(b0, b1, t0, t0, b1, t1);
    }
  }
  return { positions, uvs, indices };
}

function chartAt(tx: number, ty: number, padding: number): { k: number; x: number; y: number } | null {
  for (let k = 0; k < 4; k++) {
    const [ox, oy] = offset(k);
    const px = tx + 0.5 - ox, py = ty + 0.5 - oy;
    const x = 0.6 * k + px / TEXELS_PER_M, y = py / TEXELS_PER_M;
    if (padding > 0 ? px >= -padding && px <= CHART_WIDTH + padding && py >= -padding && py <= CHART_HEIGHT + padding : y >= 0 && y <= HEIGHT && x >= 0.6 * k + y / Math.sqrt(3) && x <= 0.6 * k + 0.6 + y / Math.sqrt(3)) return { k, x, y };
  }
  return null;
}

export function viewsGlb(texture: string): Buffer {
  return texturedGlb({ mesh: 'strip', texture, ...geometry(), image: png(W, H, (tx, ty) => { const at = chartAt(tx, ty, 0); return at ? viewColour(at.k) : GREY; }) });
}

export function blendedGlb(texture: string): Buffer {
  return texturedGlb({ mesh: 'strip', texture, ...geometry(), image: png(W, H, (tx, ty) => { const at = chartAt(tx, ty, PADDING); return at ? blended(at.x) : GREY; }) });
}
