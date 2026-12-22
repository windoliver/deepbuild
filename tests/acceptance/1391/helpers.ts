import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #1391.f93abba1',
  2: 'AC2 #1391.05a95111',
  3: 'AC3 #1391.9c2a442a',
  4: 'AC4 #1391.62b46b5c',
  5: 'AC5 #1391.ff817495',
  6: 'AC6 #1391.ad9e862c',
  7: 'AC7 #1391.8c774889',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown, max = 600): string => { const s = JSON.stringify(v) ?? String(v); return s.length > max ? `${s.slice(0, max)}…` : s; };
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${tilde(shown(v))}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${tilde(shown(v))}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${tilde(shown(v))}`).toBe('string');
  return v as string;
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${tilde(shown(v))}`).toBe(true);
  return v as number;
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 60).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => f.includes(n)), `${what}: a failure names ${n}; the failures were:\n  ${failures.slice(0, 60).join('\n  ')}`).toBe(true);
}
export const fmt = (x: number): string => String(Number(x.toPrecision(5)));

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
export function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (r.status === 0) return '';
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-1391-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    requireMetal();
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1391-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function sub(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function writeAsset(dir: string, bytes: Buffer, ext = ''): Asset {
  const sha = sha256(bytes); const path = join(dir, `${sha}${ext}`);
  writeFileSync(path, bytes);
  return { sha, path };
}

export function uniformHdr(dir: string): Asset {
  const [w, h] = [8, 4]; const body = Buffer.alloc(w * h * 4);
  for (let k = 0; k < w * h; k++) body.set([128, 128, 128, 129], k * 4);
  return writeAsset(dir, Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, 'latin1'), body]), '.hdr');
}

export type Planted = 'stop_on_tile_mean' | 'sky_pdf_ignores_solid_angle' | 'halves_by_parity';
const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };
export function runFinals(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', HARDWARE_YES), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, ...calls] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(stdout.trim()) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const [adapter, ...rest] = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(rest.length, `${name}: one reply per call`).toBe(calls.length);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  return rest;
}

export interface Stop { noise: number; min?: number; every?: number }
export interface PathFields { samples: number; bounces?: number; batch?: number; stop?: Stop }
export interface FinalOptions { path: PathFields; size: Size; from?: number; frames?: number; assets?: Asset[]; match?: { iou: number; exposure: number } }
export interface Asset { sha: string; path: string }
export const LIT_ONLY_IN_THE_FINAL = { iou: 0.9, exposure: 20 };
export function finalCall(doc: string, o: FinalOptions): JsonObject {
  return {
    call: 'view3d', class: 'export', doc, look: look(), size: o.size, fps: 30, from: o.from ?? 0, frames: o.frames ?? 1,
    capture: 'every', targets: ['final', 'linear', 'ids'], receipt: true,
    export: { frames: 'path_traced', path: { ...o.path } as unknown as JsonObject, ...(o.match ? { match: { ...o.match } } : {}) },
    ...(o.assets ? { assets: Object.fromEntries(o.assets.map((a) => [a.sha, a.path])) } : {}),
  };
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  expect(reply['code'], `${what} was rendered, not refused, failed or blocked: ${tilde(shown(reply, 1500))}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameAt(frames: JsonObject[], n: number, what: string): JsonObject {
  const f = frames.filter((x) => x['frame'] === n).at(-1);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export function finalReceipt(reply: JsonObject, what: string): JsonObject {
  return obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Rgb32 { width: number; height: number; at: (x: number, y: number, c: number) => number; bytes: Buffer }
export function linearOf(out: string, frame: JsonObject, size: Size, what: string): Rgb32 {
  const file = readNamed(out, frame['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y, c) => file.readFloatLE((y * size[0] + x) * 16 + c * 4), bytes: file };
}
export function finalPng(out: string, frame: JsonObject, what: string): Buffer {
  return readNamed(out, frame['final'], 'png', `${what}: the final target`);
}
export interface Image { width: number; height: number; rgba: Uint8Array }
export function decodePng(png: Buffer): Image {
  expect(png.subarray(1, 4).toString('latin1'), 'a PNG').toBe('PNG');
  let pos = 8; let width = 0; let height = 0; let color = 0; const idat: Buffer[] = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos); const type = png.subarray(pos + 4, pos + 8).toString('latin1'); const body = png.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!; expect(body[8], 'an 8-bit PNG').toBe(8); expect(body[12], 'a PNG without interlace').toBe(0); }
    if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  const channels = color === 6 ? 4 : color === 2 ? 3 : color === 0 ? 1 : 0;
  expect(channels, `a grey, RGB or RGBA PNG (color type ${color})`).toBeGreaterThan(0);
  const raw = inflateSync(Buffer.concat(idat)); const stride = width * channels;
  const rows = new Uint8Array(width * height * channels); const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= channels ? rows[y * stride + i - channels]! : 0; const b = y > 0 ? rows[(y - 1) * stride + i]! : 0;
      const c = i >= channels && y > 0 ? rows[(y - 1) * stride + i - channels]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rows[y * stride + i] = (x + [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
    }
  }
  for (let k = 0; k < width * height; k++) for (let c = 0; c < 4; c++) rgba[k * 4 + c] = c === 3 && channels < 4 ? 255 : rows[k * channels + (channels === 1 ? 0 : Math.min(c, channels - 1))]!;
  return { width, height, rgba };
}
const fromSrgb = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export function luminance8(image: Image, x: number, y: number): number {
  const at = (c: number): number => fromSrgb(image.rgba[(y * image.width + x) * 4 + c]!);
  return 0.2126 * at(0) + 0.7152 * at(1) + 0.0722 * at(2);
}
export type Ids = (x: number, y: number) => string | null;
export function idsOf(out: string, frame: JsonObject, what: string): Ids {
  const image = decodePng(readNamed(out, frame['ids'], 'png', `${what}: the object-ID pass`));
  const picks = obj(frame['picks'], `${what}: picks`);
  return (x, y) => {
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return null;
    const o = (y * image.width + x) * 4;
    const pick = (image.rgba[o]! + image.rgba[o + 1]! * 256 + image.rgba[o + 2]! * 65_536 + image.rgba[o + 3]! * 16_777_216) >>> 0;
    if (pick === 0) return null;
    const id = picks[String(pick)];
    return typeof id === 'string' ? id : `unknown:${pick}`;
  };
}
const holds = (ids: Ids, x: number, y: number, id: string): boolean => [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dy]) => ids(x + dx!, y + dy!) === id);
export const flatIn = (a: Ids, b: Ids, x: number, y: number, id: string): boolean => holds(a, x, y, id) && holds(b, x, y, id);
export const luminance = (img: Rgb32, x: number, y: number): number => 0.2126 * img.at(x, y, 0) + 0.7152 * img.at(x, y, 1) + 0.0722 * img.at(x, y, 2);

export const TILE = 16;
export interface TileMaps { samples: number[]; error: number[]; columns: number; paths: number; summary: { min: number; median: number; max: number } }
export function tileMapsOf(out: string, reply: JsonObject, position: number, size: Size, what: string): TileMaps {
  const receipt = finalReceipt(reply, what);
  const samples = obj(receipt['samples'], `${what}: receipt.final.samples under path.stop`);
  const summary = { min: num(samples['min'], `${what}: samples.min`), median: num(samples['median'], `${what}: samples.median`), max: num(samples['max'], `${what}: samples.max`) };
  const columns = Math.ceil(size[0] / TILE); const count = columns * Math.ceil(size[1] / TILE);
  const read = (field: string, ext: 'u32' | 'f32'): number[] => {
    const file = readNamed(out, arr(receipt[field], `${what}: receipt.final.${field}`)[position], ext, `${what}: ${field}[${position}]`);
    expect(file.length, `${what}: ${field} holds one ${ext} a tile`).toBe(count * 4);
    return Array.from({ length: count }, (_, k) => (ext === 'u32' ? file.readUInt32LE(k * 4) : file.readFloatLE(k * 4)));
  };
  const map = read('samples_map', 'u32');
  const pixelsIn = (k: number): number => Math.min(TILE, size[0] - (k % columns) * TILE) * Math.min(TILE, size[1] - Math.floor(k / columns) * TILE);
  return { samples: map, error: read('error_map', 'f32'), columns, summary, paths: map.reduce((sum, n, k) => sum + n * pixelsIn(k), 0) };
}
export function tileMeans(img: Rgb32): number[] {
  const means: number[] = [];
  for (let ty = 0; ty < img.height; ty += TILE) for (let tx = 0; tx < img.width; tx += TILE) {
    let sum = 0;
    for (let y = ty; y < ty + TILE; y++) for (let x = tx; x < tx + TILE; x++) sum += luminance(img, x, y);
    means.push(sum / TILE ** 2);
  }
  return means;
}
export const tileName = (k: number, columns: number): string => `tile (${k % columns}, ${Math.floor(k / columns)})`;

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(): JsonObject {
  return {
    id: 'look-1391-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #1391 acceptance look: no tone map, an exposure of scale 1.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}

const WRITER = 'agent:sess-alpha';
export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1391 acceptance fixture.`, size, camera: 'cam', seed: 1_391_391, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
export const ball = (radius: number, pos: V3, mat: string): JsonObject => ({ kind: 'ball@1', params: { radius, segments: 256 }, at: { pos }, material: mat });
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rgb: V3): JsonObject => material({ base_color: [...rgb, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 });
export const emitting = (base: JsonObject, radiance: number): JsonObject => material({ ...(base['params'] as JsonObject), emission: [1, 1, 1, 1], emission_strength: radiance });
export const perspective = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far: 100 } });
export const ortho = (position: V3, target: V3, width: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position, target, view_width: width, near: 0.05, far: 100 } });
export const envSky = (sha: string): JsonObject =>
  ({ kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: sha, intensity: 1 } } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export interface Pinhole { position: V3; target: V3; fov: number; size: Size }
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
export function pinholeBasis(cam: Pinhole): { f: V3; r: V3; u: V3; focal: number } {
  const f = unit3(sub3(cam.target, cam.position)); const r = unit3(cross3(f, [0, 1, 0]));
  return { f, r, u: cross3(r, f), focal: Math.max(...cam.size) / 2 / Math.tan((cam.fov * Math.PI) / 360) };
}
