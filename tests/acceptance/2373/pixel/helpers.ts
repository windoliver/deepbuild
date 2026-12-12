import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { TOOL, deep, job, openWorld, outputOf, shaOf, statusOf, stored, type Json, type Outcome, type World } from '../../125/jobs/helpers.ts';
import { ASSET_TOOLS, blank, hexOf, pixelChecks, png, put, registersPixelGrid, rgbOf, unpng, type Image } from '../../195/sprites/helpers.ts';

export type { Image, Json, Outcome, World };
export { job, png, stored, unpng };

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const TIMEOUT = 3_600_000;
export const AC = { 1: 'AC1 #2373.39126de0', 2: 'AC2 #2373.45ab31bf', 3: 'AC3 #2373.7317cb37', 7: 'AC7 #2373.84e56e89' } as const;
export const PLANTS = { topLeft: 'snap_block_top_left', noGrid: 'snap_without_support', visitOrder: 'snap_ties_by_visit_order' } as const;

export const PALETTE = [
  '#0b0d14', '#262b44', '#3e4a6b', '#5b6ee1', '#8fb8de', '#e8eef2', '#7a3b2e', '#c46a3d',
  '#e9b66d', '#f4e3b5', '#2f5d3a', '#4f9a4a', '#9bd16b', '#6b2f5d', '#b5487a', '#7d7d7d',
];

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const pixelHash = (img: Image): string => sha256(Buffer.concat([Buffer.from(`${img.width}x${img.height}\n`), Buffer.from(opaqueOrClear(img))]));
const show = (v: unknown, n = 1200): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

function opaqueOrClear(img: Image): Uint8Array {
  const out = Uint8Array.from(img.rgba);
  for (let i = 0; i < out.length; i += 4) if (out[i + 3] === 0) out.fill(0, i, i + 4);
  return out;
}

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fromIndices(w: number, h: number, palette: string[], at: (x: number, y: number) => number): Image {
  const img = blank(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x, y, rgbOf(palette[at(x, y)]!));
  return img;
}

export function enlarged(img: Image, k: number): Image {
  const out = blank(img.width * k, img.height * k);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const o = (Math.floor(y / k) * img.width + Math.floor(x / k)) * 4;
    out.rgba.set(img.rgba.subarray(o, o + 4), (y * out.width + x) * 4);
  }
  return out;
}

function softened(img: Image): Image {
  const pass = (src: Image, dx: number, dy: number): Image => {
    const out = blank(src.width, src.height);
    for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
      const at = (xx: number, yy: number): number => (Math.min(src.height - 1, Math.max(0, yy)) * src.width + Math.min(src.width - 1, Math.max(0, xx))) * 4;
      const [a, b, c] = [at(x - dx, y - dy), at(x, y), at(x + dx, y + dy)];
      for (let ch = 0; ch < 4; ch++) out.rgba[(y * src.width + x) * 4 + ch] = Math.round((src.rgba[a + ch]! + src.rgba[b + ch]! + src.rgba[c + ch]!) / 3);
    }
    return out;
  };
  return pass(pass(img, 1, 0), 0, 1);
}

export const keyOf = (img: Image, x: number, y: number): number => {
  const o = (y * img.width + x) * 4;
  return (img.rgba[o]! << 16) | (img.rgba[o + 1]! << 8) | img.rgba[o + 2]!;
};
export function distinctColors(img: Image): number {
  const seen = new Set<number>();
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) seen.add(keyOf(img, x, y));
  return seen.size;
}

function noisedTo(img: Image, colors: number, block: number, seed: number): Image {
  const out: Image = { width: img.width, height: img.height, rgba: Uint8Array.from(img.rgba) };
  const seen = new Set<number>();
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) seen.add(keyOf(out, x, y));
  const next = seeded(seed);
  while (seen.size < colors) {
    const [x, y] = [Math.floor(next() * out.width), Math.floor(next() * out.height)];
    if (x % block < 2 || x % block >= block - 2 || y % block < 2 || y % block >= block - 2) continue;
    const o = (y * out.width + x) * 4;
    const moved = [0, 1, 2].map((ch) => Math.min(255, Math.max(0, out.rgba[o + ch]! + Math.floor(next() * 5) - 2)));
    const key = (moved[0]! << 16) | (moved[1]! << 8) | moved[2]!;
    if (seen.has(key)) continue;
    out.rgba.set(moved, o);
    seen.add(key);
  }
  return out;
}

function spriteOf64(): Image {
  const next = seeded(2373);
  const at = new Uint8Array(64 * 64).fill(2);
  const stamp = (x0: number, y0: number, w: number, h: number, c: number): void => {
    for (let y = y0; y < Math.min(64, y0 + h); y++) for (let x = x0; x < Math.min(64, x0 + w); x++) at[y * 64 + x] = c;
  };
  for (let i = 0; i < 24; i++) stamp(Math.floor(next() * 60), Math.floor(next() * 60), 2 + Math.floor(next() * 9), 2 + Math.floor(next() * 9), Math.floor(next() * 16));
  for (let i = 0; i < 20; i++) at[Math.floor(next() * 64) * 64 + Math.floor(next() * 64)] = Math.floor(next() * 16);
  return fromIndices(64, 64, PALETTE, (x, y) => at[y * 64 + x]!);
}

export interface Recorded { result: Image; bytes: Buffer; expected: Image }
export function recorded1024(): Recorded {
  const expected = spriteOf64();
  const result = noisedTo(softened(enlarged(expected, 16)), 300, 16, 23730);
  return { result, bytes: png(result), expected };
}

export function mixedGrid1024(): Image {
  const next = seeded(2374);
  const left = Array.from({ length: 64 * 32 }, () => Math.floor(next() * 16));
  const right = Array.from({ length: 87 * 44 }, () => Math.floor(next() * 16));
  return fromIndices(1024, 1024, PALETTE, (x, y) => (x < 512 ? left[(y >> 4) * 32 + (x >> 4)]! : right[Math.floor((y + 10) / 12) * 44 + Math.floor((x - 512 + 10) / 12)]!));
}

export async function drawingWorld(plant?: string): Promise<World> {
  await registersPixelGrid();
  const w = await openWorld(plant ? { plant } : {});
  const installed = await deep(w, ['install', ASSET_TOOLS]);
  expect(installed.code, `deep install packages/jobs/asset-tools beside meshgen: ${installed.out}`).toBe(0);
  return w;
}

export function deliver(w: World, byPrompt: Record<string, Buffer>): void {
  w.provider.script = (_stage, body) => ({ files: { frame_0: byPrompt[String(body['prompt'] ?? '')] ?? Buffer.alloc(0) } });
}

export const drawArgs = (prompt: string, size: [number, number], cell: number, palette: string[]): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: 1, size, pixel: { cell, palette } }), inputs: [],
});

function firstDifference(got: Image, want: Image): string | null {
  if (got.width !== want.width || got.height !== want.height) return `is ${got.width} × ${got.height}, not ${want.width} × ${want.height}`;
  for (let y = 0; y < want.height; y++) for (let x = 0; x < want.width; x++) {
    const o = (y * want.width + x) * 4;
    const [g, e] = [got.rgba.subarray(o, o + 4), want.rgba.subarray(o, o + 4)];
    const same = g[3] === e[3] && (e[3] === 0 || (g[0] === e[0] && g[1] === e[1] && g[2] === e[2]));
    if (!same) return `differs from the expected frame first at (${x}, ${y}): it is ${hexOf(g[0]!, g[1]!, g[2]!)} alpha ${g[3]}, the expected ${hexOf(e[0]!, e[1]!, e[2]!)} alpha ${e[3]}`;
  }
  return null;
}

function snappedFrame(w: World, r: Outcome, what: string): { frame: Image | null; failures: string[] } {
  if (statusOf(r) !== 'done') return { frame: null, failures: [`${what} isn't done: ${r.text.slice(0, 1500)}`] };
  const bytes = stored(w, shaOf(r, 'frame.0'));
  if (!bytes) return { frame: null, failures: [`${what}'s frame.0 isn't in the evidence store: ${show(r.value['outputs'], 600)}`] };
  return { frame: unpng(bytes), failures: [] };
}

export async function frameAgainst(w: World, r: Outcome, want: Image, what: string): Promise<string[]> {
  const { frame, failures } = snappedFrame(w, r, what);
  if (!frame) return failures;
  const out: string[] = [];
  const diff = firstDifference(frame, want);
  if (diff) out.push(`${what}'s frame.0 ${diff}`);
  console.log(`${what}: frame.0 ${shaOf(r, 'frame.0')}, pixels ${pixelHash(frame)}`);
  return out;
}

export async function passesPixelGrid(w: World, r: Outcome, palette: string[], cell: number): Promise<string[]> {
  const bytes = stored(w, shaOf(r, 'frame.0'));
  if (!bytes) return [];
  const checks = await pixelChecks();
  return (await checks.gridHolds([{ name: 'frame.0', bytes, frame: 1 } as { name: string; bytes: Buffer }], palette, cell)).map((f) => `pixel.grid fails the snapped frame: ${f}`);
}

export function snapOf(r: Outcome): Json | undefined {
  const made = outputOf(r, 'frame.0')?.['made_by'] as Json | undefined;
  return made?.['snap'] as Json | undefined;
}

export function evidencePngs(w: World): Set<string> {
  const root = join(w.base.root, 'evidence');
  const out = new Set<string>();
  if (!existsSync(root)) return out;
  for (const d of readdirSync(root)) {
    if (!/^[0-9a-f]{2}$/.test(d)) continue;
    for (const f of readdirSync(join(root, d))) {
      const bytes = readFileSync(join(root, d, f));
      if (bytes.subarray(1, 4).toString('latin1') === 'PNG') out.add(`${d}${f}`);
    }
  }
  return out;
}

export function withGridOver(img: Image, step: number, hex = '#ff00ff'): Image {
  const out: Image = { width: img.width, height: img.height, rgba: Uint8Array.from(img.rgba) };
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) if (x % step === 0 || y % step === 0) put(out, x, y, rgbOf(hex));
  return out;
}

export { statusOf, shaOf, show };
