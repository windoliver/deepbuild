import { encodePng } from '../161/helpers.ts';
import { SIXTEEN } from '../2376/fixtures.ts';

export type Legend = Record<string, number | 'none'>;
export type Box = [number, number, number, number];

export const PALETTE = SIXTEEN;
export const CELL: [number, number] = [16, 16];

export const HEART_LEGEND: Legend = { '.': 'none', r: 2, w: 12 };
export const HEART = [
  '................',
  '................',
  '...rrr....rrr...',
  '..rrwrr..rrrrr..',
  '.rrwrrrrrrrrrrr.',
  '.rrwrrrrrrrrrrr.',
  '.rrrrrrrrrrrrrr.',
  '.rrrrrrrrrrrrrr.',
  '..rrrrrrrrrrrr..',
  '...rrrrrrrrrr...',
  '....rrrrrrrr....',
  '.....rrrrrr.....',
  '......rrrr......',
  '.......rr.......',
  '................',
  '................',
];
export const HEART_OPAQUE_BOX: Box = [1, 2, 14, 12];
export const HEART_LONE = 1;
export const HEART_UPSIDE_DOWN_FIRST_ROW = 3;

export const WALK_LEGEND: Legend = { '.': 'none', e: 0, l: 1, h: 4, b: 9 };
const TOP = [
  '................',
  '......hhhh......',
  '......hhhe......',
  '......hhhh......',
  '.......bb.......',
  '......bbbb......',
  '.....bbbbbb.....',
  '.....bbbbbb.....',
  '......bbbb......',
];
const BOTTOM = ['................', '................', '................'];
const PASSING = [...TOP, '.....l...ll.....', '.....l...ll.....', '....ll...lll....', '....l....l.l....', ...BOTTOM];
export const WALK = [
  [...TOP, '......l..l......', '......l..l......', '.....ll..ll.....', '................', ...BOTTOM],
  PASSING,
  [...TOP, '.....l...ee.....', '.....l...le.....', '....ll...ele....', '....l....e......', ...BOTTOM],
  [...PASSING],
];
export const WALK_CHANGED = { from: 1, to: 2, count: 7, box: [9, 9, 3, 4] as Box, opaqueBoth: 6 };
export const WALK_EQUAL = { frame: 3, against: 1 };

export const OFF_FRAME = 2;
export const OFF_PIXEL: [number, number] = [7, 5];
export const OFF_COLOR = '#3d63b9';

export const READ_LEGEND: Record<string, number | 'none'> = Object.fromEntries([
  ['.', 'none'],
  ...PALETTE.map((_, i) => ['0123456789abcdefghijklmnopqrstuvwxyz'[i]!, i]),
]);

export function rowsInReadLegend(rows: string[], legend: Legend): string[] {
  const back = Object.fromEntries(Object.entries(READ_LEGEND).map(([ch, v]) => [String(v), ch]));
  return rows.map((row) => [...row].map((ch) => back[String(legend[ch])]).join(''));
}

export function countsInReadLegend(rows: string[], legend: Legend): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rowsInReadLegend(rows, legend)) for (const ch of row) counts[ch] = (counts[ch] ?? 0) + 1;
  return counts;
}

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export function expectedRgba(rows: string[], legend: Legend): Uint8Array {
  const out = new Uint8Array(rows.length * [...rows[0]!].length * 4);
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const v = legend[ch];
    if (v !== 'none' && v !== undefined) out.set([...rgbOf(PALETTE[v]!), 255], (y * row.length + x) * 4);
  }));
  return out;
}

export function stripPng(frames: string[][], legend: Legend, off?: { frame: number; pixel: [number, number]; color: string }): Buffer {
  const [w, h] = CELL;
  const width = w * frames.length;
  const rgba = new Uint8Array(width * h * 4);
  frames.forEach((rows, k) => {
    const one = expectedRgba(rows, legend);
    for (let y = 0; y < h; y++) rgba.set(one.subarray(y * w * 4, (y + 1) * w * 4), (y * width + k * w) * 4);
  });
  if (off) rgba.set([...rgbOf(off.color), 255], (off.pixel[1] * width + off.frame * w + off.pixel[0]) * 4);
  return encodePng(width, h, rgba);
}

export const framePng = (rows: string[], legend: Legend): Buffer => encodePng(CELL[0], CELL[1], expectedRgba(rows, legend));

export function bigJob(): { palette: string[]; cell: [number, number]; legend: Legend; frames: string[][] } {
  const keys = '.0123456789abcdef';
  const legend: Legend = Object.fromEntries([...keys].map((ch, i) => [ch, i === 0 ? 'none' : i - 1]));
  const frames = Array.from({ length: 64 }, (_, f) => Array.from({ length: 64 }, (_, y) => Array.from({ length: 64 }, (_, x) => keys[(x * 7 + y * 3 + f * 5 + ((x * y) >> 3)) % keys.length]!).join('')));
  return { palette: PALETTE, cell: [64, 64], legend, frames };
}
