import type { Rgb } from './albedo-reference.ts';

export interface Share { mean: number; error: number }
export interface SlabShares { reflected: Share; transmitted: Share }

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  const word = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  return () => (word() + (word() >>> 11) / 2_097_152) / 4_294_967_296;
}

const shareOf = (count: number, paths: number): Share => {
  const mean = count / paths;
  return { mean, error: Math.sqrt((mean * (1 - mean)) / paths) };
};

export function walkSlab(thickness: number, meanFreePath: number, paths: number, seed: number): SlabShares {
  const random = mulberry32(seed);
  const depth = thickness / meanFreePath;
  let back = 0;
  for (let k = 0; k < paths; k++) {
    let at = -Math.log(1 - random());
    while (at > 0 && at < depth) at += (2 * random() - 1) * -Math.log(1 - random());
    if (at <= 0) back += 1;
  }
  return { reflected: shareOf(back, paths), transmitted: shareOf(paths - back, paths) };
}

export const walkChannels = (thickness: number, radius: Rgb, paths: number): SlabShares[] => radius.map((r, c) => walkSlab(thickness, r, paths, 1396 + c));
