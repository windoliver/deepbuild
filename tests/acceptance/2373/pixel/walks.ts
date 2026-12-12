import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { PIXEL_CHECKS, blank, png, put, rect, rgbOf, strip, type Image } from '../../195/sprites/helpers.ts';

export type { Image };
export { png };

export const AC = { 4: 'AC4 #2373.04316a7c', 5: 'AC5 #2373.0290944e' } as const;
export const PLANT_ENV = 'DEEP_2373_PLANT';
export const PLANTS = { colorsAlphaSize: 'grid_colors_alpha_size_only', wholeBlocksOnly: 'grid_whole_blocks_only' } as const;
export const CELL = 16;
export const WALK_PALETTE = ['#14121c', '#3a4466', '#5d8aa8', '#c9d4dd', '#b85c38', '#e0a96d', '#4a7c59', '#a3c585'];
const [INK, SHIRT, BODY, LIGHT, BELT, SKIN, PANTS] = WALK_PALETTE as [string, string, string, string, string, string, string, string];

function walker(step: number): Image {
  const f = blank(CELL, CELL);
  rect(f, 6, 1, 4, 4, SKIN);
  put(f, 8, 2, rgbOf(INK));
  put(f, 7, 3, rgbOf(LIGHT));
  rect(f, 5, 5, 6, 4, SHIRT);
  put(f, 4 + (step % 2), 6, rgbOf(SKIN));
  rect(f, 5, 9, 6, 1, BELT);
  put(f, 7 + (step % 2), 9, rgbOf(LIGHT));
  rect(f, 5, 10, 6, 2, PANTS);
  const [a, b] = [[5, 9], [6, 8], [5, 9], [4, 10]][step]!;
  rect(f, a!, 12, 2, 2, PANTS);
  rect(f, b!, 12, 2, 2, PANTS);
  rect(f, a!, 14, 2, 1, INK);
  rect(f, b!, 14, 2, 1, INK);
  return f;
}
export const walkFrames = (): Image[] => [0, 1, 2, 3].map(walker);
export const walk = (): Image => strip(walkFrames());

export function flatFrame(): Image {
  return rect(blank(CELL, CELL), 0, 0, CELL, CELL, BODY);
}
export function checksOf2px(): Image {
  const f = blank(CELL, CELL);
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) put(f, x, y, rgbOf(((x >> 1) + (y >> 1)) % 2 ? LIGHT : INK));
  return f;
}

export function nearestScaled(img: Image, frames: number, factor: number): Image {
  const side = img.height;
  const to = Math.round(side * factor);
  const out = blank(to * frames, to);
  for (let f = 0; f < frames; f++) for (let y = 0; y < to; y++) for (let x = 0; x < to; x++) {
    const o = (Math.floor(y / factor) * img.width + f * side + Math.floor(x / factor)) * 4;
    out.rgba.set(img.rgba.subarray(o, o + 4), (y * out.width + f * to + x) * 4);
  }
  return out;
}

export function frameOf(img: Image, k: number): Image {
  const side = img.height;
  const f = blank(side, side);
  for (let y = 0; y < side; y++) f.rgba.set(img.rgba.subarray((y * img.width + (k - 1) * side) * 4, (y * img.width + k * side) * 4), y * side * 4);
  return f;
}

function same(img: Image, x: number, y: number, u: number, v: number): boolean {
  const [i, j] = [(y * img.width + x) * 4, (v * img.width + u) * 4];
  return img.rgba[i + 3] === img.rgba[j + 3] && (img.rgba[i + 3] === 0 || (img.rgba[i] === img.rgba[j] && img.rgba[i + 1] === img.rgba[j + 1] && img.rgba[i + 2] === img.rgba[j + 2]));
}
export function runsThrough(img: Image, x: number, y: number): { row: number; column: number } {
  let [l, r, t, b] = [x, x, y, y];
  while (l > 0 && same(img, l - 1, y, x, y)) l--;
  while (r < img.width - 1 && same(img, r + 1, y, x, y)) r++;
  while (t > 0 && same(img, x, t - 1, x, y)) t--;
  while (b < img.height - 1 && same(img, x, b + 1, x, y)) b++;
  return { row: r - l + 1, column: b - t + 1 };
}

export type Asset = { name: string; bytes: Buffer };
type GridHolds = (assets: Asset[], palette: string[], cell: number) => string[] | Promise<string[]>;
let loaded: Promise<GridHolds> | undefined;
async function gridHoldsFn(): Promise<GridHolds> {
  const m = (await import(pathToFileURL(PIXEL_CHECKS).href)) as { gridHolds?: unknown };
  expect(typeof m.gridHolds, 'packages/jobs/asset-tools/check/pixel.mjs exports gridHolds').toBe('function');
  return m.gridHolds as GridHolds;
}
export async function gridHolds(assets: Asset[], palette: string[], cell: number, plant?: string): Promise<string[]> {
  const fn = await (loaded ??= gridHoldsFn());
  const was = process.env[PLANT_ENV];
  if (plant) process.env[PLANT_ENV] = plant;
  else delete process.env[PLANT_ENV];
  try {
    return await fn(assets, palette, cell);
  } finally {
    if (was === undefined) delete process.env[PLANT_ENV];
    else process.env[PLANT_ENV] = was;
  }
}

export const coded = (failures: string[], code: string): string[] => failures.filter((f) => f.startsWith(code));
