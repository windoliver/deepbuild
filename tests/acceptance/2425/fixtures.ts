import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface Frame { width: number; height: number; rgba: Uint8Array }
type Lab = [number, number, number];

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const colour = (await import(pathToFileURL(join(REPO, 'packages/jobs/meshgen/check/colour.mjs')).href)) as {
  oklab: (r: number, g: number, b: number) => Lab;
  mulberry32: (seed: number) => () => number;
};
const pngTool = (await import(pathToFileURL(join(REPO, 'packages/jobs/meshgen/tool/png.mjs')).href)) as {
  pinnedRgba: (width: number, height: number, rgba: Uint8Array) => Buffer;
  decodePng: (bytes: Buffer) => { width: number; height: number; data: Uint8Array };
};

export const HOLD = 0.02;
export const CLEAR = -1;
export const PALETTE = ['#1b1f2a', '#e2bc96', '#3d6fb5', '#5a5ec4', '#4a4e5e', '#a03c48', '#b8402e', '#d06a2c'];
export const [OUTLINE, SKIN, SHIRT, SHIRT_DEEP, LEGS, BUCKLE_OLD, BUCKLE_NEW, BUCKLE_SIDE] = PALETTE as [string, string, string, string, string, string, string, string];
export const SHEEN = '#1870ea';
export const BUCKLE_LATER = '#c44a1d';
export const CLIP_SHEEN = '#7690e1';
export const CLIP_FLASH = '#6554cb';

export const WALK = { frames: 24, side: 32, cell: 8, seed: 2426, noise: 3 } as const;
export const PATCH = { x: 13, y: 13, w: 5, h: 5 } as const;
export const BUCKLE = { x: 15, y: 19, w: 2, h: 2, changesAt: 7 } as const;
const SWING = [0, 1, 2, 1, 0, -1, -2, -1];

export const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
export const hexAt = (f: Frame, x: number, y: number): string => {
  const o = (y * f.width + x) * 4;
  return `#${[0, 1, 2].map((c) => f.rgba[o + c]!.toString(16).padStart(2, '0')).join('')}`;
};
export const alphaAt = (f: Frame, x: number, y: number): number => f.rgba[(y * f.width + x) * 4 + 3]!;
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const png = (f: Frame): Buffer => pngTool.pinnedRgba(f.width, f.height, f.rgba);
export const unpng = (bytes: Buffer): Frame => { const d = pngTool.decodePng(bytes); return { width: d.width, height: d.height, rgba: Uint8Array.from(d.data) }; };

const inBox = (x: number, y: number, b: { x: number; y: number; w: number; h: number }): boolean => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
const blank = (width: number, height: number): Frame => ({ width, height, rgba: new Uint8Array(width * height * 4) });
function paint(f: Frame, x: number, y: number, hex: string): void {
  const o = (y * f.width + x) * 4;
  f.rgba.set([...rgbOf(hex), 255], o);
}

function walkBody(x: number, y: number): string | null {
  if (x >= 12 && x < 20 && y >= 3 && y < 10) return SKIN;
  if (x >= 9 && x < 23 && y >= 11 && y < 22) return SHIRT;
  return null;
}

export function walkSource(f: number): Frame {
  const out = blank(WALK.side, WALK.side);
  const s = SWING[f % SWING.length]!;
  for (let y = 0; y < WALK.side; y++) {
    for (let x = 0; x < WALK.side; x++) {
      const body = walkBody(x, y);
      if (body && inBox(x, y, PATCH)) paint(out, x, y, SHEEN);
      else if (body && inBox(x, y, BUCKLE)) paint(out, x, y, f < BUCKLE.changesAt ? BUCKLE_OLD : f === BUCKLE.changesAt ? BUCKLE_NEW : BUCKLE_LATER);
      else if (body) paint(out, x, y, body);
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => walkBody(x + dx!, y + dy!))) paint(out, x, y, OUTLINE);
      else if (y >= 23 && y < 31 && ((x >= 11 + s && x < 14 + s) || (x >= 18 - s && x < 21 - s))) paint(out, x, y, LEGS);
    }
  }
  return out;
}

export function noised(frames: Frame[], seed: number, codes: number): Frame[] {
  const next = colour.mulberry32(seed);
  return frames.map((f) => ({ width: f.width, height: f.height, rgba: Uint8Array.from(f.rgba, (v) => Math.min(255, Math.max(0, v + Math.floor(next() * (2 * codes + 1)) - codes))) }));
}

export interface Recorded { source: Frame[]; bytes: Buffer[] }
export function recordedWalk(): Recorded {
  const source = noised(Array.from({ length: WALK.frames }, (_, f) => walkSource(f)), WALK.seed, WALK.noise);
  return { source, bytes: source.map(png) };
}

const labsOf = (palette: string[]): Lab[] => palette.map((h) => colour.oklab(...rgbOf(h)));
const dist = (p: Lab, q: Lab): number => Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);

export interface Snapped { indices: Int8Array[]; tie: number; edge: number }
export function heldIndices(source: Frame[], palette: string[], hold: number): Snapped {
  const labs = labsOf(palette);
  const indices: Int8Array[] = [];
  let tie = Infinity;
  let edge = Infinity;
  source.forEach((f, k) => {
    const was = k > 0 && source[k - 1]!.width === f.width && source[k - 1]!.height === f.height ? indices[k - 1] : undefined;
    const now = new Int8Array(f.width * f.height);
    for (let p = 0; p < now.length; p++) {
      const [r, g, b, a] = [f.rgba[p * 4]!, f.rgba[p * 4 + 1]!, f.rgba[p * 4 + 2]!, f.rgba[p * 4 + 3]!];
      const before = was?.[p];
      const clear = before === undefined ? a < 128 : before === CLEAR ? a <= 153 : a < 102;
      if (clear) { now[p] = CLEAR; continue; }
      const lab = colour.oklab(r, g, b);
      const d = labs.map((l) => dist(lab, l));
      const order = d.map((v, i) => [v, i] as const).sort((u, v) => u[0] - v[0] || u[1] - v[1]);
      tie = Math.min(tie, order[1]![0] - order[0]![0]);
      const nearest = order[0]![1];
      if (before !== undefined && before !== CLEAR && before !== nearest) {
        const above = d[before]! - d[nearest]!;
        edge = Math.min(edge, Math.abs(above - hold));
        now[p] = above <= hold ? before : nearest;
      } else now[p] = nearest;
    }
    indices.push(now);
  });
  return { indices, tie, edge };
}

export function framesOf(indices: Int8Array[], palette: string[], width: number, height: number): Frame[] {
  return indices.map((ix) => {
    const out = blank(width, height);
    ix.forEach((i, p) => { if (i !== CLEAR) out.rgba.set([...rgbOf(palette[i]!), 255], p * 4); });
    return out;
  });
}

export function heldWalk(hold = HOLD): Frame[] {
  return framesOf(heldIndices(recordedWalk().source, PALETTE, hold).indices, PALETTE, WALK.side, WALK.side);
}
export function aloneWalk(): Frame[] {
  return recordedWalk().source.map((f) => framesOf(heldIndices([f], PALETTE, 0).indices, PALETTE, f.width, f.height)[0]!);
}

const samePixel = (a: Frame, b: Frame, p: number): boolean => {
  const [x, y] = [a.rgba[p * 4 + 3]!, b.rgba[p * 4 + 3]!];
  if (x === 0 && y === 0) return true;
  return x === y && a.rgba[p * 4] === b.rgba[p * 4] && a.rgba[p * 4 + 1] === b.rgba[p * 4 + 1] && a.rgba[p * 4 + 2] === b.rgba[p * 4 + 2];
};
export function changesBetween(a: Frame, b: Frame): number {
  let n = 0;
  for (let p = 0; p < a.width * a.height; p++) if (!samePixel(a, b, p)) n++;
  return n;
}
export const pairChanges = (frames: Frame[]): number[] => frames.slice(1).map((f, i) => changesBetween(frames[i]!, f));
export const flipsOf = (frames: Frame[], loop: boolean): number => pairChanges(frames).reduce((s, n) => s + n, 0) + (loop ? changesBetween(frames[frames.length - 1]!, frames[0]!) : 0);
export function pixelsHash(frames: Frame[]): string {
  const h = createHash('sha256');
  for (const f of frames) {
    h.update(`${f.width}x${f.height}\n`);
    const out = Uint8Array.from(f.rgba);
    for (let i = 0; i < out.length; i += 4) if (out[i + 3] === 0) out.fill(0, i, i + 4);
    h.update(out);
  }
  return h.digest('hex');
}

export function firstDifference(got: Frame, want: Frame): [number, number] | null {
  if (got.width !== want.width || got.height !== want.height) return [-1, -1];
  for (let p = 0; p < want.width * want.height; p++) if (!samePixel(got, want, p)) return [p % want.width, Math.floor(p / want.width)];
  return null;
}

export const stripOf = (frames: Frame[]): Frame => {
  const { width, height } = frames[0]!;
  const out = blank(width * frames.length, height);
  frames.forEach((f, k) => { for (let y = 0; y < height; y++) out.rgba.set(f.rgba.subarray(y * width * 4, (y + 1) * width * 4), (y * out.width + k * width) * 4); });
  return out;
};

export interface Blinks { perFrame: number[]; total: number; opaqueInThree: number; share: number; worst: { frame: number; count: number } }
export function blinksOf(frames: Frame[], loop: boolean): Blinks {
  const n = frames.length;
  const middles = loop && n >= 3 ? Array.from({ length: n }, (_, f) => f) : Array.from({ length: Math.max(0, n - 2) }, (_, k) => k + 1);
  const perFrame = new Array<number>(n).fill(0);
  let opaqueInThree = 0;
  for (const f of middles) {
    const [a, b, c] = [frames[(f - 1 + n) % n]!, frames[f]!, frames[(f + 1) % n]!];
    for (let p = 0; p < b.width * b.height; p++) {
      if (a.rgba[p * 4 + 3] === 0 || b.rgba[p * 4 + 3] === 0 || c.rgba[p * 4 + 3] === 0) continue;
      opaqueInThree++;
      const same = (u: Frame, v: Frame): boolean => [0, 1, 2, 3].every((ch) => u.rgba[p * 4 + ch] === v.rgba[p * 4 + ch]);
      if (same(a, c) && !same(a, b)) perFrame[f]!++;
    }
  }
  const total = perFrame.reduce((s, v) => s + v, 0);
  const count = Math.max(...perFrame);
  return { perFrame, total, opaqueInThree, share: opaqueInThree ? total / opaqueInThree : 0, worst: { frame: perFrame.indexOf(count) + 1, count } };
}

export const TORCH = { frames: 5, side: 16, seed: 24250 } as const;
export const TORCH_PALETTE = ['#5a3a22', '#f2c94c', '#e07b28', '#c0392b'];
export function torch(): Frame[] {
  const next = colour.mulberry32(TORCH.seed);
  return Array.from({ length: TORCH.frames }, () => {
    const out = blank(TORCH.side, TORCH.side);
    for (let y = 0; y < TORCH.side; y++) {
      for (let x = 0; x < TORCH.side; x++) {
        if (x >= 7 && x < 9 && y >= 8 && y < 15) paint(out, x, y, TORCH_PALETTE[0]!);
        else if (x >= 6 && x < 10 && y >= 2 && y < 8) paint(out, x, y, TORCH_PALETTE[1 + Math.floor(next() * 3)]!);
      }
    }
    return out;
  });
}

export const CLIP = { frames: 12, still: [48, 64] as [number, number], scale: 8, offset: [168, 40] as [number, number], canvas: 720, key: '#ff00ff' } as const;
const LEG_COLUMNS = [14, 15, 16, 17, 18, 19, 20, 21, 26, 27, 28, 29];
const clipPart = (x: number, y: number): 'head' | 'shirt' | 'hem' | 'leg' | null => {
  if (x >= 16 && x < 32 && y >= 6 && y < 22) return 'head';
  if (x >= 13 && x < 35 && y >= 25 && y < 45) return 'shirt';
  if (x >= 12 && x < 36 && y >= 24 && y < 46) return 'hem';
  if (((x >= 14 && x < 22) || (x >= 26 && x < 34)) && y >= 46 && y < 62) return 'leg';
  return null;
};
export const bandOf = (x: number): number => Math.floor((x - 12) / 2);
function clipCell(x: number, y: number, f: number | null): string | null {
  const part = clipPart(x, y);
  if (part === 'head') return SKIN;
  if (part === 'hem') return SHIRT;
  if (part === 'shirt') return f === null ? SHIRT_DEEP : bandOf(x) === f ? CLIP_FLASH : CLIP_SHEEN;
  if (part === 'leg') return f !== null && LEG_COLUMNS[f] === x ? SKIN : LEGS;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => clipPart(x + dx!, y + dy!)) ? OUTLINE : null;
}
export function clipStill(): Frame {
  const out = blank(CLIP.still[0], CLIP.still[1]);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) { const c = clipCell(x, y, null); if (c) paint(out, x, y, c); }
  return out;
}
export function clipCanvas(f: number): Frame {
  const out = blank(CLIP.canvas, CLIP.canvas);
  const [ox, oy] = CLIP.offset;
  for (let y = 0; y < CLIP.canvas; y++) {
    for (let x = 0; x < CLIP.canvas; x++) {
      const [cx, cy] = [Math.floor((x - ox) / CLIP.scale), Math.floor((y - oy) / CLIP.scale)];
      const inside = x >= ox && y >= oy && cx < CLIP.still[0] && cy < CLIP.still[1];
      paint(out, x, y, (inside && clipCell(cx, cy, f)) || CLIP.key);
    }
  }
  return out;
}
export const clipCanvases = (): Frame[] => Array.from({ length: CLIP.frames }, (_, f) => clipCanvas(f));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2];
  if (!dir) throw Error('usage: node tests/acceptance/2425/fixtures.ts <folder>');
  mkdirSync(dir, { recursive: true });
  recordedWalk().bytes.forEach((b, i) => { writeFileSync(join(dir, `frame_${i}.png`), b); console.log(`frame_${i}.png ${sha256(b)}`); });
}
