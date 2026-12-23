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
  1: 'AC1 #1394.829cd0d3',
  2: 'AC2 #1394.91982d85',
  3: 'AC3 #1394.768ab072',
  4: 'AC4 #1394.020b0b4b',
  5: 'AC5 #1394.f764a020',
  6: 'AC6 #1394.fa92e9a5',
  7: 'AC7 #1394.706e6f3e',
  8: 'AC8 #1394.80b0b79a',
} as const;
export const TIMEOUT = 7_200_000;
export const EVIDENCE = join(REPO, 'docs', 'evidence', '1394');
const WAIT_MINUTES = '60';
export const RGB = ['red', 'green', 'blue'] as const;

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown, max = 600): string => { const s = tilde(JSON.stringify(v) ?? String(v)); return s.length > max ? `${s.slice(0, max)}…` : s; };
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${shown(v)}`).toBe(true);
  return v as number;
}
export function vec(v: JsonValue | undefined, what: string): V3 {
  const a = arr(v, what).map((x, i) => num(x, `${what}[${i}]`));
  expect(a.length, `${what} holds three numbers`).toBe(3);
  return a as V3;
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') blocked(`live frames and finals draw on macOS's Metal device; this is ${process.platform}`);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const EXE = process.platform === 'win32' ? 'deep-gpu.exe' : 'deep-gpu';
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  if (r.status === 0) return '';
  const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`).split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-4000);
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1394-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', EXE), join(dir, EXE));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, EXE);
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1394-')); });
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
export function writeAsset(dir: string, bytes: Buffer): { sha: string; path: string } {
  const sha = sha256(bytes); const path = join(dir, sha);
  writeFileSync(path, bytes);
  return { sha, path };
}

export type Planted = 'majorant_half_height' | 'medium_removed';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' }), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde((r.stdout ?? '').slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export function runWithRays(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const [adapter, ...rest] = runGpu(bin, out, [{ call: 'adapter' }, ...calls], planted);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  return rest;
}
export function answered(reply: JsonObject, what: string): JsonObject {
  expect(reply['code'], `${what} was answered, not refused, failed or blocked: ${shown(reply, 1500)}`).toBeUndefined();
  expect(reply['error'], `${what} was answered without an error: ${shown(reply, 1500)}`).toBeUndefined();
  return reply;
}

export function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export function floatsOf(out: string, hash: JsonValue | undefined, count: number, what: string): Float32Array {
  const file = readNamed(out, hash, 'f32', what);
  expect(file.length, `${what} holds ${count} f32 values`).toBe(count * 4);
  return Float32Array.from({ length: count }, (_, i) => file.readFloatLE(i * 4));
}
export type Picture = (x: number, y: number) => V3;
export function pictureOf(out: string, hash: JsonValue | undefined, size: Size, what: string): Picture {
  const v = floatsOf(out, hash, size[0] * size[1] * 4, what);
  return (x, y) => { const o = (y * size[0] + x) * 4; return [v[o]!, v[o + 1]!, v[o + 2]!]; };
}
export function firstFrame(reply: JsonObject, what: string): JsonObject {
  const frames = arr(answered(reply, what)['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame`).toBe(1);
  return obj(frames[0], `${what}: frames[0]`);
}
export function idsOf(out: string, frame: JsonObject, what: string): (x: number, y: number) => string | null {
  const png = readNamed(out, frame['ids'], 'png', `${what}: the object-ID pass`);
  const image = decodeRgba(png); const picks = obj(frame['picks'], `${what}: picks`);
  return (x, y) => {
    const o = (y * image.width + x) * 4; const b = image.rgba;
    const pick = (b[o]! + b[o + 1]! * 256 + b[o + 2]! * 65_536 + b[o + 3]! * 16_777_216) >>> 0;
    return pick === 0 ? null : String(picks[String(pick)] ?? `unknown:${pick}`);
  };
}
function decodeRgba(png: Buffer): { width: number; height: number; rgba: Uint8Array } {
  let pos = 8; let width = 0; let height = 0; const idat: Buffer[] = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos); const type = png.toString('latin1', pos + 4, pos + 8); const body = png.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); expect([body[8], body[9]], 'an 8-bit RGBA PNG').toEqual([8, 6]); }
    if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)); const stride = width * 4; const rgba = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? rgba[y * stride + i - 4]! : 0; const b = y > 0 ? rgba[(y - 1) * stride + i]! : 0; const c = i >= 4 && y > 0 ? rgba[(y - 1) * stride + i - 4]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      rgba[y * stride + i] = (raw[y * (stride + 1) + 1 + i]! + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]!) & 255;
    }
  }
  return { width, height, rgba };
}

export interface Medium { sigma_a: V3; sigma_s: V3; density?: number; phase?: 'isotropic' | 'hg'; g?: number }
export type Majorant = 'exact' | 'procedural' | 'trilinear';
export const extinction = (m: Medium): V3 => m.sigma_a.map((a, c) => (m.density ?? 1) * (a + m.sigma_s[c]!)) as V3;
export const fogBox = (size: V3, medium: Medium): JsonObject => ({ kind: 'fog', shape: 'box', size, edge: 0, medium: { ...medium }, majorant: 'exact' });
export const fogBall = (radius: number, medium: Medium): JsonObject => ({ kind: 'fog', shape: 'ellipsoid', size: [2 * radius, 2 * radius, 2 * radius], edge: 0, medium: { ...medium }, majorant: 'exact' });
export interface Estimate { mean: V3; se: V3 }
export const estimateOf = (v: JsonValue | undefined, what: string): Estimate => {
  const o = obj(v, what);
  return { mean: vec(o['mean'], `${what}: mean`), se: vec(o['se'], `${what}: se`) };
};
export function samplesOf(reply: JsonObject, samples: number, what: string): JsonObject {
  expect(answered(reply, what)['samples'], `${what} states its sample count`).toBe(samples);
  return reply;
}
export function mediaOf(v: JsonValue | undefined, item: string, what: string): { hash: string; majorant: string } {
  const m = obj(obj(v, `${what}: media`)[item], `${what}: media.${item}`);
  expect(m['hash'], `${what}: ${item}'s medium has an identity hash`).toMatch(/^[0-9a-f]{64}$/);
  expect(['exact', 'procedural', 'trilinear'], `${what}: ${item}'s majorant names its proof kind`).toContain(m['majorant']);
  return { hash: m['hash'] as string, majorant: m['majorant'] as string };
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-1394-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #1394 acceptance look: no tone map, an exposure of scale 1.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
};
const WRITER = 'agent:sess-alpha';
export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1394 acceptance fixture.`, size, camera: 'cam', seed: 1394, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, items: withIds,
  };
}
export const camera = (position: V3, target: V3, fov: number, far = 100): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far } });
export const box = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
export const matte = (rho: number): JsonObject => ({ kind: 'material@1', params: { base_color: [rho, rho, rho, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 } });
export const sun = (illuminance: number, elevation: number): JsonObject => ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: true }, at: { rot: [-elevation, 0, 0] } });
export const blackSky = (range: number): JsonObject => ({
  kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], froxels: { cells: [160, 90], slices: 64, range } },
});
export const volume = (params: JsonObject, pos: V3): JsonObject => ({ kind: 'volume@1', params, at: { pos } });

export interface Shot { doc: string; size: Size; assets?: Record<string, string>; targets?: string[] }
export const liveCall = (s: Shot): JsonObject => ({
  call: 'view3d', class: 'export', doc: s.doc, look: LOOK, size: s.size, fps: 30, from: 0, frames: 1, capture: 'every', targets: s.targets ?? ['final', 'linear', 'ids'], receipt: true, volumes: true,
  ...(s.assets ? { assets: { ...s.assets } } : {}),
});
export const finalCall = (s: Shot & { samples: number; bounces: number; store: string }): JsonObject => ({
  ...liveCall(s), store: s.store, export: { frames: 'path_traced', path: { samples: s.samples, bounces: s.bounces }, match: { iou: 0, exposure: 1000 } },
});
export const referenceCall = (s: Shot & { samples: number; scatters?: number }): JsonObject => ({
  call: 'medium_reference', doc: s.doc, look: LOOK, size: s.size, samples: s.samples, seed: 1394, ...(s.scatters ? { scatters: s.scatters } : {}), ...(s.assets ? { assets: { ...s.assets } } : {}),
});

export const luminance = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
