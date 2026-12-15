import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { expect } from 'vitest';
import { jpeg } from '../1486/helpers.ts';
import { isObject } from '../499/video/helpers.ts';
import { readPng, refusal, sha256, show, type Image, type JsonObject, type JsonValue } from '../1488/helpers.ts';

export type Rgb = [number, number, number];

export const PROFILE_NAME = 'Display P3';
export const SRGB_LIKE_NAME = 'Studio Monitor RGB';
export const CUT_NAME = 'Wide Gamut Cut Short';

export const PLANT = {
  keepsBytes: 'intake_keeps_profile_bytes',
  convertsEveryTagged: 'intake_converts_every_tagged',
  ignoresGamma: 'intake_ignores_gamma',
  probeDecodes: 'probe_decodes_for_tag',
  raisesNothing: 'intake_raises_no_notice',
} as const;

export const NOTICE = 'image.profile_unapplied';

const D50: Rgb = [0.9642, 1, 0.8249];
const D65_XY: [number, number] = [0.3127, 0.329];
const P3_XY: [number, number][] = [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]];
const SRGB_XY: [number, number][] = [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]];
type M3 = [Rgb, Rgb, Rgb];

const xyz = ([x, y]: [number, number]): Rgb => [x / y, 1, (1 - x - y) / y];
const apply = (m: M3, v: Rgb): Rgb => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Rgb;
const times = (a: M3, b: M3): M3 => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j]! + r[1] * b[1][j]! + r[2] * b[2][j]!)) as M3;
function inverse(m: M3): M3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h; const B = f * g - d * i; const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((v) => v / det)) as M3;
}
function toXyz(primaries: [number, number][]): M3 {
  const p = primaries.map(xyz);
  const m: M3 = [[p[0]![0], p[1]![0], p[2]![0]], [p[0]![1], p[1]![1], p[2]![1]], [p[0]![2], p[1]![2], p[2]![2]]];
  const s = apply(inverse(m), xyz(D65_XY));
  return m.map((r) => r.map((v, j) => v * s[j]!)) as M3;
}
const BRADFORD: M3 = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];
function adaptToD50(): M3 {
  const from = apply(BRADFORD, xyz(D65_XY));
  const to = apply(BRADFORD, D50);
  return times(inverse(BRADFORD), times([[to[0] / from[0], 0, 0], [0, to[1] / from[1], 0], [0, 0, to[2] / from[2]]], BRADFORD));
}
const CHAD = adaptToD50();

const decodeSrgb = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encodeSrgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const P3_TO_SRGB = times(inverse(toXyz(SRGB_XY)), toXyz(P3_XY));
export function p3LinearInSrgb(c: Rgb): Rgb {
  return apply(P3_TO_SRGB, c.map((v) => decodeSrgb(v / 255)) as Rgb);
}
export function p3ToSrgb(c: Rgb): Rgb {
  return p3LinearInSrgb(c).map((v) => Math.round(encodeSrgb(Math.min(1, Math.max(0, v))) * 255)) as Rgb;
}
export const outOfSrgb = (c: Rgb): boolean => p3LinearInSrgb(c).some((v) => v < -1e-3 || v > 1 + 1e-3);

const s15 = (v: number): Buffer => { const b = Buffer.alloc(4); b.writeInt32BE(Math.round(v * 65536)); return b; };
const ascii = (s: string): Buffer => Buffer.from(s, 'latin1');
const pad4 = (b: Buffer): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
function mluc(text: string): Buffer {
  const utf16 = Buffer.from(text, 'utf16le').swap16();
  const head = Buffer.alloc(28);
  head.write('mluc', 0, 'latin1');
  head.writeUInt32BE(1, 8); head.writeUInt32BE(12, 12);
  head.write('enUS', 16, 'latin1');
  head.writeUInt32BE(utf16.length, 20); head.writeUInt32BE(28, 24);
  return Buffer.concat([head, utf16]);
}
const xyzTag = (v: Rgb): Buffer => Buffer.concat([ascii('XYZ '), Buffer.alloc(4), ...v.map(s15)]);
const sf32 = (m: M3): Buffer => Buffer.concat([ascii('sf32'), Buffer.alloc(4), ...m.flat().map(s15)]);
function srgbCurve(): Buffer {
  const head = Buffer.alloc(12);
  head.write('para', 0, 'latin1');
  head.writeUInt16BE(3, 8);
  return Buffer.concat([head, ...[2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045].map(s15)]);
}

export interface Icc { bytes: Buffer; cutAt: number }
export function iccProfile(name: string, primaries: 'p3' | 'srgb'): Icc {
  const colorants = times(CHAD, toXyz(primaries === 'p3' ? P3_XY : SRGB_XY));
  const curve = srgbCurve();
  const tags: [string, Buffer][] = [
    ['desc', mluc(name)], ['cprt', mluc('No copyright, use freely')], ['wtpt', xyzTag(D50)], ['chad', sf32(CHAD)],
    ['rXYZ', xyzTag([colorants[0][0], colorants[1][0], colorants[2][0]])],
    ['gXYZ', xyzTag([colorants[0][1], colorants[1][1], colorants[2][1]])],
    ['bXYZ', xyzTag([colorants[0][2], colorants[1][2], colorants[2][2]])],
    ['rTRC', curve], ['gTRC', curve], ['bTRC', curve],
  ];
  const table = Buffer.alloc(4 + 12 * tags.length);
  table.writeUInt32BE(tags.length, 0);
  const data: Buffer[] = [];
  let at = 128 + table.length;
  let curveAt = 0;
  let cutAt = 0;
  tags.forEach(([sig, body], k) => {
    const shared = sig.endsWith('TRC') && curveAt > 0;
    const offset = shared ? curveAt : at;
    if (sig === 'rTRC') curveAt = at;
    table.write(sig, 4 + 12 * k, 'latin1');
    table.writeUInt32BE(offset, 8 + 12 * k);
    table.writeUInt32BE(body.length, 12 + 12 * k);
    if (!shared) { const padded = pad4(body); data.push(padded); at += padded.length; }
    if (sig === 'cprt') cutAt = at;
  });
  const header = Buffer.alloc(128);
  const size = 128 + table.length + data.reduce((n, b) => n + b.length, 0);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(0x04300000, 8);
  header.write('mntr', 12, 'latin1'); header.write('RGB ', 16, 'latin1'); header.write('XYZ ', 20, 'latin1');
  [2026, 1, 1, 0, 0, 0].forEach((v, k) => header.writeUInt16BE(v, 24 + 2 * k));
  header.write('acsp', 36, 'latin1');
  header.writeUInt32BE(0xf6d6, 68); header.writeUInt32BE(0x10000, 72); header.writeUInt32BE(0xd32d, 76);
  return { bytes: Buffer.concat([header, table, ...data]), cutAt };
}

export type Tag =
  | { kind: 'none' }
  | { kind: 'srgb' }
  | { kind: 'gamma'; gamma: number }
  | { kind: 'icc'; name: string; profile: Buffer };

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([ascii(type), body])) >>> 0);
  return Buffer.concat([head, body, crc]);
}
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function idat(width: number, height: number, samples: Uint8Array, channels: 3 | 4, level = 6): Buffer {
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(samples.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return deflateSync(raw, { level });
}
export function pngOf(width: number, height: number, samples: Uint8Array, tag: Tag, channels: 3 | 4 = 3, compressed?: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = channels === 3 ? 2 : 6;
  const extra: Buffer[] = [];
  if (tag.kind === 'srgb') extra.push(chunk('sRGB', Buffer.from([0])));
  if (tag.kind === 'gamma') { const g = Buffer.alloc(4); g.writeUInt32BE(Math.round(tag.gamma * 100000)); extra.push(chunk('gAMA', g)); }
  if (tag.kind === 'icc') extra.push(chunk('iCCP', Buffer.concat([ascii(tag.name), Buffer.from([0, 0]), deflateSync(tag.profile)])));
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), ...extra, chunk('IDAT', compressed ?? idat(width, height, samples, channels)), chunk('IEND', Buffer.alloc(0))]);
}

export function chunksOf(png: Buffer): { type: string; body: Buffer }[] {
  const out: { type: string; body: Buffer }[] = [];
  let at = 8;
  while (at + 8 <= png.length) {
    const length = png.readUInt32BE(at);
    out.push({ type: png.toString('latin1', at + 4, at + 8), body: png.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return out;
}

export function jpegWithIcc(width: number, height: number, rgb: Uint8Array, profile: Buffer): Buffer {
  const file = jpeg(width, height, rgb);
  const body = Buffer.concat([ascii('ICC_PROFILE\0'), Buffer.from([1, 1]), profile]);
  const app2 = Buffer.concat([Buffer.from([0xff, 0xe2, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  const afterApp0 = file[3] === 0xe0 ? 4 + file.readUInt16BE(4) : 2;
  return Buffer.concat([file.subarray(0, afterApp0), app2, file.subarray(afterApp0)]);
}

export function flat(width: number, height: number, color: Rgb): Uint8Array {
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) rgb.set(color, i * 3);
  return rgb;
}

export const P3_COLORS: Rgb[] = [[200, 100, 50], [100, 160, 120], [128, 128, 128]];
export const P3_EXPECTED: Rgb[] = [[215, 93, 31], [78, 162, 116], [128, 128, 128]];
export const BAND = 4;
export const P3_SIZE: [number, number] = [BAND * P3_COLORS.length, BAND];
export function bands(colors: Rgb[]): Uint8Array {
  const [w, h] = [BAND * colors.length, BAND];
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb.set(colors[Math.floor(x / BAND)]!, (y * w + x) * 3);
  return rgb;
}
export const p3Profile = (): Buffer => iccProfile(PROFILE_NAME, 'p3').bytes;
export const p3Png = (): Buffer => pngOf(P3_SIZE[0], P3_SIZE[1], bands(P3_COLORS), { kind: 'icc', name: PROFILE_NAME, profile: p3Profile() });
export const p3Jpeg = (): Buffer => jpegWithIcc(16, 16, flat(16, 16, P3_COLORS[0]!), p3Profile());

export const PALETTE: string[] = [
  '#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179',
  '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57',
];
const hexRgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
export const GRID_SIDE = 16;
export function paletteGrid(): Uint8Array {
  const rgb = new Uint8Array(GRID_SIDE * GRID_SIDE * 3);
  for (let y = 0; y < GRID_SIDE; y++) for (let x = 0; x < GRID_SIDE; x++) rgb.set(hexRgb(PALETTE[(x + 5 * y) % 16]!), (y * GRID_SIDE + x) * 3);
  return rgb;
}
export const gridPng = (): Buffer => pngOf(GRID_SIDE, GRID_SIDE, paletteGrid(), { kind: 'srgb' });

export function keptFixtures(): { name: string; bytes: Buffer }[] {
  const rgb = bands([[200, 100, 50], [100, 160, 120]]);
  const [w, h] = [BAND * 2, BAND];
  return [
    { name: 'the untagged PNG', bytes: pngOf(w, h, rgb, { kind: 'none' }) },
    { name: 'the sRGB-tagged PNG', bytes: pngOf(w, h, rgb, { kind: 'srgb' }) },
    { name: `the PNG whose embedded profile "${SRGB_LIKE_NAME}" has sRGB's primaries and curve`, bytes: pngOf(w, h, rgb, { kind: 'icc', name: SRGB_LIKE_NAME, profile: iccProfile(SRGB_LIKE_NAME, 'srgb').bytes }) },
  ];
}

export const GAMMA_SIDE = 8;
export const gammaPng = (gamma: number): Buffer => pngOf(GAMMA_SIDE, GAMMA_SIDE, flat(GAMMA_SIDE, GAMMA_SIDE, [128, 128, 128]), { kind: 'gamma', gamma });

export const CUT_SIDE = 16;
export const CUT_COLOR: Rgb = [200, 100, 50];
export function cutProfile(): Buffer {
  const { bytes, cutAt } = iccProfile(CUT_NAME, 'p3');
  return bytes.subarray(0, cutAt);
}
export const cutPng = (): Buffer => pngOf(CUT_SIDE, CUT_SIDE, flat(CUT_SIDE, CUT_SIDE, CUT_COLOR), { kind: 'icc', name: CUT_NAME, profile: cutProfile() });

export const WIDE_SIDE = 16;
export const WIDE_OUT: Rgb[] = [[255, 0, 0], [0, 255, 0]];
export const WIDE_IN: Rgb[] = [[200, 100, 50], [100, 160, 120], [128, 128, 128]];
export const isWideOut = (i: number): boolean => i % 7 === 3;
export const WIDE_CLIPPED = 37;
export function widePixels(): Uint8Array {
  const rgb = new Uint8Array(WIDE_SIDE * WIDE_SIDE * 3);
  let out = 0; let kept = 0;
  for (let i = 0; i < WIDE_SIDE * WIDE_SIDE; i++) rgb.set(isWideOut(i) ? WIDE_OUT[out++ % WIDE_OUT.length]! : WIDE_IN[kept++ % WIDE_IN.length]!, i * 3);
  return rgb;
}
export const widePng = (): Buffer => pngOf(WIDE_SIDE, WIDE_SIDE, widePixels(), { kind: 'icc', name: PROFILE_NAME, profile: p3Profile() });

export function checkFixtures(): void {
  const icc = p3Profile();
  expect(icc.readUInt32BE(0), 'fixture: the Display P3 profile\'s header names its own length').toBe(icc.length);
  expect(P3_COLORS.map(p3ToSrgb), 'fixture: the published Display P3 primaries and sRGB curve take the three colors to the issue\'s sRGB values').toEqual(P3_EXPECTED);
  const cut = cutProfile();
  expect(cut.length < cut.readUInt32BE(0), `fixture: the cut-short profile holds ${cut.length} B of the ${cut.readUInt32BE(0)} its header names`).toBe(true);
  const rgb = widePixels();
  let clipped = 0;
  for (let i = 0; i < WIDE_SIDE * WIDE_SIDE; i++) if (outOfSrgb([rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!])) clipped++;
  expect(clipped, 'fixture: the wide-gamut fixture holds the clipped count it states').toBe(WIDE_CLIPPED);
}

export const stored = (evidence: string, h: string): string => join(evidence, h.slice(0, 2), h.slice(2));

export interface Intake { reply: JsonObject; asset: JsonObject; sha: string; bytes: Buffer | null }
export function intakeOf(reply: JsonObject | undefined, evidence: string, file: string, what: string): Intake {
  expect(isObject(reply ?? null), `${what}: media_import answers`).toBe(true);
  const r = reply as JsonObject;
  expect(refusal(r), `${what}: the intake refuses the picture: ${show(r)}`).toBeNull();
  expect(isObject(r['asset']), `${what}: media_import answers an asset: ${show(r)}`).toBe(true);
  const asset = r['asset'] as JsonObject;
  const sha = asset['sha256'];
  expect(typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha), `${what}: the asset has a SHA-256: ${show(asset)}`).toBe(true);
  const h = sha as string;
  const source = readFileSync(file);
  const bytes = existsSync(stored(evidence, h)) ? readFileSync(stored(evidence, h)) : sha256(source) === h ? source : null;
  if (bytes) expect(sha256(bytes), `${what}: the asset's bytes hash to its name`).toBe(h);
  return { reply: r, asset, sha: h, bytes };
}
export function assetImage(i: Intake, what: string): Image {
  expect(i.bytes, `${what}: the asset ${i.sha} is neither in the run's evidence store nor the imported file`).not.toBeNull();
  return readPng(i.bytes!);
}

export function rgbAt(img: Image, x: number, y: number): Rgb {
  const o = (y * img.width + x) * 4;
  return [img.rgba[o]!, img.rgba[o + 1]!, img.rgba[o + 2]!];
}
const off = (a: Rgb, b: Rgb): number => Math.max(...a.map((v, k) => Math.abs(v - b[k]!)));
export const tuple = (c: Rgb): string => `(${c.join(', ')})`;
export function pixelFailures(img: Image, want: (x: number, y: number) => { expected: Rgb; stored: Rgb }, what: string, within = 1): string[] {
  const out: string[] = [];
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const got = rgbAt(img, x, y);
      const { expected, stored: was } = want(x, y);
      if (off(got, expected) > within) out.push(`${what}: the pixel (${x}, ${y}) is ${tuple(got)}, where the converted picture has ${tuple(expected)} within ${within} code a channel (stored ${tuple(was)})`);
    }
  }
  return out;
}
export const bandWant = (stored: Rgb[], expected: Rgb[]) => (x: number): { expected: Rgb; stored: Rgb } => ({ expected: expected[Math.floor(x / BAND)]!, stored: stored[Math.floor(x / BAND)]! });

export function madeByColor(asset: JsonObject): JsonObject | null {
  const m = asset['made_by'];
  return isObject(m) && isObject(m['color']) ? m['color'] : null;
}

export function imageStream(asset: JsonValue | undefined): JsonObject | null {
  if (!isObject(asset) || !isObject(asset['probe']) || !Array.isArray(asset['probe']['streams'])) return null;
  const s = asset['probe']['streams'].find((x) => isObject(x) && x['type'] === 'image');
  return isObject(s) ? s : null;
}
export function sourceProbe(i: Intake, fileSha: string): JsonObject | null {
  if (isObject(i.reply['source']) && i.reply['source']['sha256'] === fileSha) return imageStream(i.reply['source']);
  return i.sha === fileSha ? imageStream(i.asset) : null;
}

export interface Job { op: string; file: JsonValue; decodes: JsonValue }
export function workerJobs(listed: JsonObject, pid: JsonValue | undefined, what: string): Job[] {
  const workers = Array.isArray(listed['workers']) ? listed['workers'].filter(isObject) : [];
  const w = workers.find((x) => x['pid'] === pid);
  expect(w?.['role'], `${what}: workers lists process ${String(pid)} as a decode worker: ${show(listed)}`).toBe('decode_worker');
  const jobs = Array.isArray(w?.['jobs']) ? w['jobs'].filter(isObject) : [];
  return jobs.map((j) => ({ op: String(j['op']), file: j['file'] ?? null, decodes: j['decodes'] ?? null }));
}
export function probeDecodeFailures(jobs: Job[], fileSha: string, what: string): string[] {
  const probes = jobs.filter((j) => j.op === 'probe' && j.file === fileSha);
  if (probes.length === 0) return [`${what}: the decode worker ran no probe on the file ${fileSha}: ${JSON.stringify(jobs).slice(0, 1200)}`];
  return probes.flatMap((j) => (j.decodes === 0 ? [] : [`${what}: the probe on ${fileSha} has a decode count of ${JSON.stringify(j.decodes)}, not 0`]));
}

export function noticesIn(replies: JsonObject[]): JsonObject[] {
  const out: JsonObject[] = [];
  for (const r of replies) for (const key of ['issues', 'notices']) if (Array.isArray(r[key])) out.push(...r[key].filter(isObject));
  return out;
}
export function noticeFailures(replies: JsonObject[], assetSha: string, profile: string, what: string): string[] {
  const all = noticesIn(replies);
  const named = all.filter((n) => n['code'] === NOTICE);
  if (named.length === 0) return [`${what}: no ${NOTICE} among the document's issues and notices: ${JSON.stringify(all).slice(0, 1500)}`];
  const naming = named.filter((n) => { const t = JSON.stringify(n); return t.includes(assetSha) && t.includes(profile); });
  return naming.length ? [] : [`${what}: ${NOTICE} names not both the asset ${assetSha} and the profile "${profile}": ${JSON.stringify(named).slice(0, 1500)}`];
}

export type GridHolds = (assets: { name: string; bytes: Buffer }[], palette: string[], cell: number) => string[];
export async function pixelGrid(repo: string): Promise<GridHolds> {
  const m = (await import(pathToFileURL(join(repo, 'packages', 'jobs', 'asset-tools', 'check', 'pixel.mjs')).href)) as Record<string, unknown>;
  expect(typeof m['gridHolds'], 'packages/jobs/asset-tools/check/pixel.mjs exports gridHolds, the pixel.grid check').toBe('function');
  return m['gridHolds'] as GridHolds;
}
