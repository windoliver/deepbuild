import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { expect } from 'vitest';
import {
  LOOK, PIC_H, PIC_W, board, freshStore, imageItem, one, picture, pngRgb, put, short,
  type Asset, type JsonObject,
} from '../1486/helpers.ts';

export { makePictures, scratch, useRender, type Asset } from '../1486/helpers.ts';

export const AC = { 3: 'AC3 #4370.f5600003' } as const;

export type Planted = 'applies_image_gamma' | 'skips_linear_light';
export const DEEPEST = 10;
export const LEVELS = Array.from({ length: DEEPEST + 1 }, (_, k) => k);
const BATCH = 16;

export interface Kept { size: [number, number]; rgba: Uint8Array; name: string }

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export function levelSize(k: number): [number, number] {
  return [Math.max(1, Math.ceil(PIC_W / 2 ** k)), Math.max(1, Math.ceil(PIC_H / 2 ** k))];
}

export function blobOf(size: [number, number], rgba: Uint8Array): Buffer {
  const head = Buffer.alloc(12);
  head.write('DLV1', 0, 'latin1');
  head.writeUInt32LE(size[0], 4);
  head.writeUInt32LE(size[1], 8);
  return Buffer.concat([head, rgba]);
}

export const nameOf = (size: [number, number], rgba: Uint8Array): string => sha256(blobOf(size, rgba));

function pyramidDoc(assets: readonly Asset[]): JsonObject {
  const items: JsonObject = {};
  let order = 0;
  for (const a of assets) for (const k of LEVELS) {
    const [w, h] = levelSize(k);
    const id = `p${a.n}k${k}`;
    items[id] = imageItem(id, order++, a, [0, 0, w * 0.75, h * 0.75], 'fill');
  }
  return board('pyramids-4370', [800, 500], items);
}

function proxyRows(store: string): Map<string, string[]> {
  const rows = new Map<string, string[]>();
  let files: string[] = [];
  try { files = readdirSync(join(store, 'proxies')); } catch { return rows; }
  for (const f of files) {
    for (const line of readFileSync(join(store, 'proxies', f), 'utf8').split('\n')) {
      const p = line.trim().split(' ');
      if (p.length !== 9) continue;
      const key = `${p[0]} ${p[1]}`;
      rows.set(key, [...(rows.get(key) ?? []), p[8]!]);
    }
  }
  return rows;
}

export function keptPyramids(bin: string, sources: string, workdir: string, assets: readonly Asset[], planted?: Planted): Map<string, Kept[]> {
  const out = new Map<string, Kept[]>();
  for (let b = 0; b < assets.length; b += BATCH) {
    const batch = assets.slice(b, b + BATCH);
    const store = freshStore(sources, join(workdir, `store-${planted ?? 'real'}-${b}`), batch);
    const doc = pyramidDoc(batch);
    const answer = one(bin, 'raster', { doc, look: LOOK, view: { zoom: 1 }, store, out: join(workdir, 'frame.png'), ...(planted ? { planted } : {}) });
    expect(answer['ok'], `raster${planted ? ` planted ${planted}` : ''} draws pictures ${batch[0]!.n}..${batch.at(-1)!.n} at levels 0..${DEEPEST}: ${short(answer, 800)}`).toBe(true);
    const levels = answer['levels'] as JsonObject;
    const rows = proxyRows(store);
    for (const a of batch) {
      const kept: Kept[] = LEVELS.map((k) => {
        expect(levels?.[`p${a.n}k${k}`], `raster draws picture ${a.n} at level ${k}`).toBe(k);
        const names = rows.get(`${a.hash} ${k}`) ?? [];
        expect(names.length, `the store keeps one proxy row for picture ${a.n} level ${k}, got ${names.length}`).toBe(1);
        const blob = readFileSync(join(store, names[0]!));
        expect(sha256(blob), `picture ${a.n} level ${k}: the kept level's bytes hash to the name its row gives`).toBe(names[0]);
        expect(blob.subarray(0, 4).toString('latin1'), `picture ${a.n} level ${k}: a stored level starts DLV1`).toBe('DLV1');
        const size: [number, number] = [blob.readUInt32LE(4), blob.readUInt32LE(8)];
        expect(size, `picture ${a.n} level ${k}: the level's size`).toEqual(levelSize(k));
        return { size, rgba: new Uint8Array(blob.subarray(12)), name: names[0]! };
      });
      out.set(a.hash, kept);
    }
    rmSync(store, { recursive: true, force: true });
  }
  return out;
}

function srgbDecode(e: number): number {
  return e <= 0.04045 ? e / 12.92 : Math.pow((e + 0.055) / 1.055, 2.4);
}
const LUT = Float64Array.from({ length: 256 }, (_, i) => Math.fround(srgbDecode(i / 255)));
const MIDPOINTS = Float64Array.from({ length: 255 }, (_, i) => Math.fround(srgbDecode((i + 0.5) / 255)));

function encodeLinear(v: number): number {
  const f = Math.fround(v);
  let lo = 0; let hi = 255;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (MIDPOINTS[mid]! <= f) lo = mid + 1; else hi = mid; }
  return lo;
}

export function referencePyramid(level0: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [level0];
  let [w, h] = levelSize(0);
  let sums = new Float64Array(w * h * 4);
  let counts = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = level0[i * 4 + 3]! / 255;
    sums[i * 4] = LUT[level0[i * 4]!]! * a; sums[i * 4 + 1] = LUT[level0[i * 4 + 1]!]! * a; sums[i * 4 + 2] = LUT[level0[i * 4 + 2]!]! * a; sums[i * 4 + 3] = a;
    counts[i] = 1;
  }
  for (let k = 1; k <= DEEPEST; k++) {
    const [ow, oh] = levelSize(k);
    const s = new Float64Array(ow * oh * 4);
    const c = new Float64Array(ow * oh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y >> 1) * ow + (x >> 1);
      for (let ch = 0; ch < 4; ch++) s[o * 4 + ch] = s[o * 4 + ch]! + sums[(y * w + x) * 4 + ch]!;
      c[o] = c[o]! + counts[y * w + x]!;
    }
    const px = new Uint8Array(ow * oh * 4);
    for (let i = 0; i < ow * oh; i++) {
      const a = s[i * 4 + 3]!;
      if (a > 0) for (let ch = 0; ch < 3; ch++) px[i * 4 + ch] = encodeLinear(s[i * 4 + ch]! / a);
      px[i * 4 + 3] = Math.round((a / c[i]!) * 255);
    }
    out.push(px);
    [w, h, sums, counts] = [ow, oh, s, c];
  }
  return out;
}

export function rgbaOf(rgb: Uint8Array): Uint8Array {
  const out = new Uint8Array((rgb.length / 3) * 4);
  for (let i = 0; i < rgb.length / 3; i++) { out[i * 4] = rgb[i * 3]!; out[i * 4 + 1] = rgb[i * 3 + 1]!; out[i * 4 + 2] = rgb[i * 3 + 2]!; out[i * 4 + 3] = 255; }
  return out;
}

export type Base = Record<string, string[]>;
export const NAME_HEX = 16;
export const SAMPLED_JPEGS = [0, 2, 4, 6];

export function readBase(): Base {
  return JSON.parse(readFileSync(new URL('./base-levels.json', import.meta.url), 'utf8')) as Base;
}

export function parityProblems(label: string, kept: readonly Kept[], baseNames: readonly string[] | undefined, reference: readonly Uint8Array[] | string): string[] {
  if (!baseNames || baseNames.length !== LEVELS.length) return [`INCONCLUSIVE: ${label} has no record of the base's levels in base-levels.json`];
  const problems: string[] = [];
  for (const k of LEVELS) {
    const got = kept[k]!;
    if (got.name.slice(0, NAME_HEX) === baseNames[k]) continue;
    if (typeof reference === 'string') { problems.push(`${label} level ${k}: named ${got.name.slice(0, NAME_HEX)}, not the base's ${baseNames[k]}, and ${reference}`); continue; }
    const want = reference[k]!;
    if (got.rgba.length !== want.length) { problems.push(`${label} level ${k}: ${got.rgba.length} B where the base holds ${want.length} B`); continue; }
    let worst = 0; let where = -1; let off = 0;
    for (let i = 0; i < want.length; i++) {
      const d = Math.abs(got.rgba[i]! - want[i]!);
      if (d > 1) off++;
      if (d > worst) { worst = d; where = i; }
    }
    if (off) problems.push(`${label} level ${k}: ${off} channel values differ from the base's by more than 1 LSB; the worst by ${worst} at pixel ${where >> 2} channel ${where & 3}`);
    else if (worst === 0 && nameOf(got.size, want).slice(0, NAME_HEX) === baseNames[k]) problems.push(`${label} level ${k}: byte-exact to the base, but its Level::sha256 is ${got.name}, not the base's ${baseNames[k]}`);
  }
  return problems;
}

export function referenceOf(n: number, kept: readonly Kept[], baseNames: readonly string[] | undefined): Uint8Array[] | string {
  if (n % 2 === 1) return referencePyramid(rgbaOf(picture(n).rgb));
  if (baseNames && kept[0]!.name.slice(0, NAME_HEX) === baseNames[0]) return referencePyramid(kept[0]!.rgba);
  if (SAMPLED_JPEGS.includes(n)) return referencePyramid(new Uint8Array(brotliDecompressSync(readFileSync(new URL(`./base-jpeg/${n}.rgba.br`, import.meta.url)))));
  return `INCONCLUSIVE: picture ${n} is a JPEG whose level 0 isn't the base's, and this folder holds the base's JPEG pixels only for pictures ${SAMPLED_JPEGS.join(', ')}`;
}

export function withGamma(dir: string, n: number, gamma: number): Asset {
  const bytes = pngRgb(PIC_W, PIC_H, picture(n).rgb);
  const body = Buffer.alloc(4); body.writeUInt32BE(Math.round(gamma * 100_000));
  const typed = Buffer.concat([Buffer.from('gAMA', 'latin1'), body]);
  const len = Buffer.alloc(4); len.writeUInt32BE(4);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(typed));
  const added = Buffer.concat([bytes.subarray(0, 33), len, typed, crc, bytes.subarray(33)]);
  mkdirSync(dir, { recursive: true });
  return { hash: put(dir, added), format: 'png', n, disc: picture(n).disc };
}

function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
