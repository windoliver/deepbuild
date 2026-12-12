import { png, toLinear, toSrgb8, type Rgba } from './fixtures.ts';

type Rgb = [number, number, number];
export const MAGENTA: Rgb = [255, 0, 255];
export const TEAL: Rgb = [32, 128, 128];
export const SKIN: Rgb = [232, 184, 150];
export const BOOTS: Rgb = [59, 38, 24];
export const OLIVE: Rgb = [128, 128, 0];
const [W, H] = [96, 128];

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const inBox = (x: number, y: number, x0: number, x1: number, y0: number, y1: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;

function walker(step: number, scale: number): (x: number, y: number) => 'cloak' | 'skin' | 'boots' | null {
  const swing = 6 * Math.sin(2 * Math.PI * step / 8);
  const bob = Math.round(Math.abs(Math.sin(2 * Math.PI * step / 8)));
  return (px, py) => {
    const x = (px - 48) / scale, y = (py - 122) / scale + bob;
    if (inEllipse(x, y, 0, -80, 10, 10)) return 'skin';
    for (const cx of [-7 + swing, 7 - swing]) {
      if (inBox(x, y, cx - 5, cx + 5, -7, 0)) return 'boots';
      if (inBox(x, y, cx - 5, cx + 5, -30, 0)) return 'cloak';
    }
    return inEllipse(x, y, 0, -52, 16, 24) ? 'cloak' : null;
  };
}

export interface WalkChange { recolour?: { frame: number; cloak: Rgb }; grow?: { frame: number; scale: number } }

export function walkPart(step: number, scale: number, cloak: Rgb): Buffer {
  const at = walker(step, scale);
  const colours = { cloak, skin: SKIN, boots: BOOTS };
  return png(W, H, (x, y) => { const part = at(x + 0.5, y + 0.5); return part ? [...colours[part], 255] as Rgba : [0, 0, 0, 0]; });
}

export const opaqueCount = (step: number, scale: number): number => {
  const at = walker(step, scale);
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x + 0.5, y + 0.5)) n++;
  return n;
};

export const REFERENCE = walkPart(0, 1, TEAL);

export function walk(change: WalkChange = {}): Buffer[] {
  return Array.from({ length: 8 }, (_, i) => walkPart(
    i,
    change.grow?.frame === i ? change.grow.scale : 1,
    change.recolour?.frame === i ? change.recolour.cloak : TEAL,
  ));
}

export function growScale(frame: number, ratio: number): number {
  let scale = Math.sqrt(ratio);
  for (let k = 0; k < 4; k++) scale *= Math.sqrt(ratio * opaqueCount(0, 1) / opaqueCount(frame, scale));
  return scale;
}

function coverage(step: number): Float64Array {
  const at = walker(step, 1);
  const sharp = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let n = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (at(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) n++;
      sharp[y * W + x] = n / 16;
    }
  }
  const soft = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H) { s += sharp[yy * W + xx]!; n++; }
      }
      soft[y * W + x] = s / n;
    }
  }
  return soft;
}

const mix = (c: number): Rgb => [0, 1, 2].map((k) => toSrgb8(c * toLinear(TEAL[k]!) + (1 - c) * toLinear(MAGENTA[k]!))) as Rgb;

export function keyedFrame(step: number, spill: 'kept' | 'removed'): Buffer {
  const cover = coverage(step);
  return png(W, H, (x, y) => {
    const c = cover[y * W + x]!;
    if (c < 0.5) return [...MAGENTA, 0] as Rgba;
    return [...(spill === 'removed' ? TEAL : mix(c)), 255] as Rgba;
  });
}

export const keyedWalk = (spill: (frame: number) => 'kept' | 'removed'): Buffer[] => [0, 1, 2, 3].map((i) => keyedFrame(i * 2, spill(i)));
