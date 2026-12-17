import { PALETTE, enlarged, fromIndices, seeded, type Image } from '../../2373/pixel/helpers.ts';

export const AC = { 1: 'AC1 #2424.8c96536d', 2: 'AC2 #2424.e8f4d929', 3: 'AC3 #2424.267594b9', 4: 'AC4 #2424.d46235dc' } as const;
export const SIDE = 1024;
export const BLOCKS = [16, 8, 4] as const;
export const CHANCE: Record<number, number> = { 16: 0.5625, 8: 0.625, 4: 0.75 };
export const CELL = 16;

export function gridOf(block: number, seed: number): Image {
  const n = SIDE / block;
  const next = seeded(seed);
  const at = Array.from({ length: n * n }, () => Math.floor(next() * 16));
  return enlarged(fromIndices(n, n, PALETTE, (x, y) => at[y * n + x]!), block);
}

export function noiseOf(seed: number): Image {
  const next = seeded(seed);
  const at = Array.from({ length: SIDE * SIDE }, () => Math.floor(next() * 16));
  return fromIndices(SIDE, SIDE, PALETTE, (x, y) => at[y * SIDE + x]!);
}

function cuts(next: () => number, from: number, to: number): number[] {
  const out: number[] = [];
  for (let at = from + 1 + Math.floor(next() * 7); at < to; at += 1 + Math.floor(next() * 7)) out.push(at);
  return out;
}

function lastAtOrBelow(edges: number[], v: number): number {
  let [lo, hi] = [0, edges.length - 1];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (edges[mid]! <= v) lo = mid; else hi = mid - 1;
  }
  return lo;
}

export function halfOnGrid(seed: number): Image {
  const next = seeded(seed);
  const top = Array.from({ length: 256 * 128 }, () => Math.floor(next() * 16));
  const xs = [0, ...cuts(next, 0, SIDE)];
  const ys = [512, ...cuts(next, 512, SIDE)];
  const bottom = Array.from({ length: xs.length * ys.length }, () => Math.floor(next() * 16));
  return fromIndices(SIDE, SIDE, PALETTE, (x, y) => (y < 512 ? top[(y >> 2) * 256 + (x >> 2)]! : bottom[lastAtOrBelow(ys, y) * xs.length + lastAtOrBelow(xs, x)]!));
}

export interface Named { support: number | null; chance: number | null }
export function namedIn(reason: string): Named {
  const of = (word: string): number | null => {
    const m = new RegExp(`${word}\\D{0,24}?(\\d*\\.\\d+)`).exec(reason);
    return m ? Number(m[1]) : null;
  };
  return { support: of('support'), chance: of('chance') };
}

export const NAMES_FRAME = /\bframe(?:\.0|_0| [01])\b/;
