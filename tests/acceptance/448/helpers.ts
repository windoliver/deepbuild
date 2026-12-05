import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const BASE = '2d3d772a44cf012a991da77688c85c7200333dc5';

export const AC = {
  1: 'AC1 #448.e1bd9866',
  2: 'AC2 #448.f5512d7b',
  3: 'AC3 #448.b2d43c5b',
  4: 'AC4 #448.a80cc996',
  5: 'AC5 #448.ab3f4ae3',
  6: 'AC6 #448.7c2475af',
  7: 'AC7 #448.f0497754',
  8: 'AC8 #448.83f136ed',
  9: 'AC9 #448.c63c10d9',
  10: 'AC10 #448.0a91a3dd',
  11: 'AC11 #448.b21c12c5',
} as const;

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${JSON.stringify(value)?.slice(0, 200)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe('string');
  return value as string;
}
export function bool(value: JsonValue | undefined, what: string): boolean {
  expect(typeof value, `${what} is a boolean, got ${JSON.stringify(value)?.slice(0, 200)}`).toBe('boolean');
  return value as boolean;
}
export function rgb(value: JsonValue | undefined, what: string): V3 {
  const a = arr(value, what).map((v, i) => num(v, `${what}[${i}]`));
  expect(a.length, `${what} holds three channels`).toBe(3);
  return a as V3;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export const CHANNELS = ['red', 'green', 'blue'] as const;
export const fmt = (v: readonly number[]): string => `(${v.map((x) => x.toFixed(1)).join(', ')})`;

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly (string | RegExp)[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    const hit = failures.some((f) => (typeof name === 'string' ? f.includes(name) : name.test(f)));
    expect(hit, `${what}: a failure names ${String(name)}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}
export const relOff = (got: number, want: number): number => Math.abs(got - want) / Math.abs(want);
export function channelsWithin(got: V3, want: readonly number[], tol: number, what: string): string[] {
  const out: string[] = [];
  got.forEach((g, c) => {
    if (!(relOff(g, want[c]!) <= tol)) out.push(`${what}: the ${CHANNELS[c]} channel reads ${g.toFixed(1)} lx, not ${want[c]!.toFixed(1)} within ${(tol * 100).toFixed(1)}% (off ${(relOff(g, want[c]!) * 100).toFixed(2)}%)`);
  });
  return out;
}
export const median = (xs: readonly number[]): number => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };
export const load = (): string => loadavg().map((l) => l.toFixed(1)).join(' ');

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function writeNamed(dir: string, bytes: Buffer, ext: string): { sha: string; path: string } {
  const sha = sha256(bytes);
  const path = join(dir, `${sha}.${ext}`);
  writeFileSync(path, bytes);
  return { sha, path };
}

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|scripts\/lease|throttle/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
const RUN_BIN_PREFIX = 'deep-448-bin-run-';
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function clearDeadRunBuilds(): void {
  for (const name of readdirSync(tmpdir())) {
    const pid = Number(name.slice(RUN_BIN_PREFIX.length));
    if (name.startsWith(RUN_BIN_PREFIX) && Number.isInteger(pid) && !alive(pid)) rmSync(join(tmpdir(), name), { recursive: true, force: true });
  }
}
export function useGpu(): () => string {
  const shared = join(tmpdir(), `${RUN_BIN_PREFIX}${process.ppid}`);
  const bin = join(shared, exe('deep-gpu'));
  let error = '';
  beforeAll(() => {
    if (existsSync(bin)) return;
    clearDeadRunBuilds();
    error = cargoBuild();
    if (error !== '') return;
    mkdirSync(shared, { recursive: true });
    copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), `${bin}.part`);
    renameSync(`${bin}.part`, bin);
  }, 3_600_000);
  return () => {
    expect(error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return bin;
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-448-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted =
  | 'colored_into_depth' | 'colored_no_depth' | 'colored_key_omits_color'
  | 'shadow_filter_in_color_pass' | 'shadow_filter_unclamped'
  | 'mix_prefilter_blended_each_frame' | 'area_light_as_point' | 'ambient_ignores_normal';

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '').map((l) => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(lines[0], `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'replies').map((r, i) => obj(r, `replies[${i}]`));
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies;
}
export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}
export function refusalOf(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(typeof reply['code'], `${what} is refused with a code, got ${shown(reply)}`).toBe('string');
  return reply;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(tone_map: 'none' | 'filmic', exposure: number): JsonObject {
  return {
    id: `look-448-${tone_map}-${exposure}`, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #448 acceptance look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map, exposure, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  };
}
export const PLAIN_LOOK = look('none', -Math.log2(1.2));
export const LUX_SCALE = 1 / 1000;
export const LUX_LOOK = look('none', Math.log2(1 / (1.2 * LUX_SCALE)));

export const AGENT = 'agent:sess-alpha';
export function sessionDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #448 acceptance fixture.`, size, camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export const sphere = (radius: number, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.sphere@1', params: { radius }, at: { pos }, ...extra });
export const camera = (position: V3, target: V3, fov: number, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.01, far: 60, ...extra } });
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rho: number, extra: JsonObject = {}): JsonObject => material({ base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0, ...extra });
export const sun = (illuminance: number, rot: V3, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], ...params }, at: { rot } });
export const point = (power: number, pos: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.point@1', params: { power, color: [1, 1, 1], ...params }, at: { pos } });
export const area = (power: number, pos: V3, rot: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.area@1', params: { power, color: [1, 1, 1], shape: 'rect', ...params }, at: { pos, rot } });
export const DOWN: V3 = [-90, 0, 0];
export const reflectionProbe = (pos: V3, size: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.probe@1', params: { type: 'reflection', size, ...params }, at: { pos } });
export const irradianceProbe = (pos: V3, size: V3, irradiance: JsonObject, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.probe@1', params: { type: 'irradiance', size, irradiance, ...params }, at: { pos } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const physicalSky = (params: JsonObject = {}): JsonObject => ({ kind: 'sky@1', params: { atmosphere: 'physical', sun: 'sun', ...params } });
export const rampChannel = (path: string, a: number, b: number, from: number, to: number): JsonObject =>
  ({ target: path, type: 'f32', keys: { k0: { t: `${from}s`, value: a, interp: 'linear' }, k1: { t: `${to}s`, value: b, interp: 'linear' } } });
export const linearChannel = (path: string, a: number, b: number, span: number): JsonObject => rampChannel(path, a, b, 0, span);
export const set = (id: string, path: string, value: JsonValue): JsonObject => ({ op: 'set', id, path: `items/${id}/${path}`, value });
export const toward = (elevation: number): V3 => [-elevation, 0, 0];
export const channels = (list: JsonObject[]): JsonObject => ({ channels: Object.fromEntries(list.map((c, i) => [`ch${i}`, c])) });

export interface Patch { frame: number; writer: string; ops: JsonObject[] }
export interface View3d {
  doc: string; look?: JsonObject; size: [number, number]; from?: number; frames?: number; fps?: number;
  capture?: 'every' | number[]; targets?: string[]; assets?: Record<string, string>; patches?: Patch[];
  seeks?: { after: number; to: number }[]; shadows?: boolean; cascades?: boolean; timings?: boolean;
  atmosphere?: boolean; probes?: boolean; environment?: boolean; probe_points?: [number, number][];
  bakes?: Record<string, { inputs: string; grid: string }[]>;
}
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', look: LUX_LOOK, frames: 1, capture: [0], ...(v as unknown as JsonObject) });

export interface ViewFrame {
  frame: number; raw: JsonObject; final: string | null; linear: string | null; shafts: string | null; pixel_hash: string | null; settling: boolean;
  gpu_ms: number | null; passes_ms: Map<string, number> | null;
}
const optStr = (v: JsonValue | undefined, what: string): string | null => (v === undefined || v === null ? null : str(v, what));
export function framesOf(reply: JsonObject, what: string): ViewFrame[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((v, i): ViewFrame => {
    const f = obj(v, `${what}: frames[${i}]`); const at = `${what}: frames[${i}]`;
    const passes = isObject(f['passes_ms']) ? new Map(Object.entries(f['passes_ms']).map(([k, ms]) => [k, num(ms, `${at}.passes_ms.${k}`)])) : null;
    return {
      frame: num(f['frame'], `${at}.frame`), raw: f, final: optStr(f['final'], `${at}.final`), linear: optStr(f['linear'], `${at}.linear`),
      shafts: optStr(f['shafts'], `${at}.shafts`), pixel_hash: optStr(f['pixel_hash'], `${at}.pixel_hash`), settling: f['settling'] === true,
      gpu_ms: typeof f['gpu_ms'] === 'number' ? f['gpu_ms'] : null, passes_ms: passes,
    };
  });
}
export function frameAt(frames: ViewFrame[], n: number, what: string): ViewFrame {
  const f = frames.find((x) => x.frame === n);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export const only = (reply: JsonObject, what: string): ViewFrame => { const f = framesOf(reply, what); expect(f.length, `${what}: one frame`).toBe(1); return f[0]!; };
export function hashOf(f: ViewFrame, what: string): string {
  expect(f.pixel_hash, `${what}: frame ${f.frame} has a pixel hash`).not.toBeNull();
  return f.pixel_hash!;
}

export function readNamed(out: string, hash: string | null, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Rgba { width: number; height: number; at: (x: number, y: number, c: number) => number }
export function readF32(out: string, hash: string | null, size: [number, number], what: string): Rgba {
  const file = readNamed(out, hash, 'f32', what);
  expect(file.length, `${what} holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y, c) => file.readFloatLE((y * size[0] + x) * 16 + c * 4) };
}
export const linearOf = (out: string, f: ViewFrame, size: [number, number], what: string): Rgba => readF32(out, f.linear, size, `${what}: the linear target`);

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const rad = (d: number): number => (d * Math.PI) / 180;

export interface Pinhole { position: V3; target: V3; fov: number; size: [number, number] }
export const cameraOf = (p: Pinhole): JsonObject => camera(p.position, p.target, p.fov);
export function rayAt(cam: Pinhole, sx: number, sy: number): V3 {
  const f = unit(sub(cam.target, cam.position)); const r = unit(cross(f, [0, 1, 0])); const u = cross(r, f);
  const focal = Math.max(...cam.size) / 2 / Math.tan(rad(cam.fov) / 2);
  return unit(add(add(f, scale(r, (sx - cam.size[0] / 2) / focal)), scale(u, -(sy - cam.size[1] / 2) / focal)));
}
export function project(cam: Pinhole, p: V3): [number, number] {
  const f = unit(sub(cam.target, cam.position)); const r = unit(cross(f, [0, 1, 0])); const u = cross(r, f);
  const focal = Math.max(...cam.size) / 2 / Math.tan(rad(cam.fov) / 2);
  const d = sub(p, cam.position); const z = dot(d, f);
  return [Math.floor(cam.size[0] / 2 + (focal * dot(d, r)) / z), Math.floor(cam.size[1] / 2 - (focal * dot(d, u)) / z)];
}
export function luxAtPixel(img: Rgba, x: number, y: number, rho: number, lookScale = LUX_SCALE): V3 {
  const out: V3 = [0, 0, 0];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let c = 0; c < 3; c++) out[c] = out[c]! + img.at(x + dx, y + dy, c) / 9;
  return out.map((l) => (Math.PI * l) / (rho * lookScale)) as V3;
}
export const luxAt = (img: Rgba, cam: Pinhole, p: V3, rho: number, lookScale = LUX_SCALE): V3 => { const [x, y] = project(cam, p); return luxAtPixel(img, x, y, rho, lookScale); };
export const greenAt = (img: Rgba, cam: Pinhole, p: V3): number => { const [x, y] = project(cam, p); return img.at(x, y, 1); };
export function penumbraWidth(xs: readonly number[], visibility: readonly number[]): { deepest: number; width: number } {
  let k = 0;
  visibility.forEach((v, i) => { if (v < visibility[k]!) k = i; });
  const deepest = visibility[k]!;
  const level = (q: number): number => deepest + q * (1 - deepest);
  let lo = k; while (lo + 1 < xs.length && visibility[lo + 1]! <= level(0.1)) lo++;
  let hi = lo; while (hi + 1 < xs.length && visibility[hi]! < level(0.9)) hi++;
  return { deepest, width: Math.abs(xs[hi]! - xs[lo]!) };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer): number { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  const tb = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb));
  return Buffer.concat([len, tb, crc]);
}
export function encodePngRgba(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): Buffer {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function rgbe(r: number, g: number, b: number): [number, number, number, number] {
  const m = Math.max(r, g, b);
  if (m < 1e-32) return [0, 0, 0, 0];
  const e = Math.ceil(Math.log2(m / (255 / 256)));
  const k = 256 / 2 ** e;
  return [Math.floor(r * k), Math.floor(g * k), Math.floor(b * k), e + 128];
}
export const fromRgbe = (q: readonly number[]): V3 => (q[3] === 0 ? [0, 0, 0] : [0, 1, 2].map((c) => q[c]! * 2 ** (q[3]! - 136)) as V3);
export function hdrImage(w: number, h: number, radiance: (u: number, v: number) => V3): Buffer {
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, 'latin1');
  const body = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) Buffer.from(rgbe(...radiance((x + 0.5) / w, (y + 0.5) / h))).copy(body, (y * w + x) * 4);
  return Buffer.concat([head, body]);
}

export function runLightJob(params: JsonObject, scene: Buffer, probe: Buffer): Buffer {
  const entry = join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-light.mjs');
  const input = JSON.stringify({ params, inputs: { scene: scene.toString('base64'), probe: probe.toString('base64') } });
  const run = spawnSync(process.execPath, [entry], { cwd: REPO, input: `${input}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.status, `the light job's tool exited 0; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, 'the light job\'s answer');
  expect(answer['refused'], `the light job refused: ${shown(answer)}`).toBeUndefined();
  return Buffer.from(str(obj(answer['outputs'], 'the light job\'s outputs')['grid'], 'the light job\'s grid'), 'base64');
}
export interface LightInputs { key: string; scene: Buffer; probe: Buffer; params: JsonObject }
export function lightInputsOf(reply: JsonObject, out: string, what: string): LightInputs {
  answered(reply, what);
  return {
    key: str(reply['key'], `${what}: key`),
    scene: readNamed(out, str(reply['scene'], `${what}: scene`), 'glb', `${what}: the scene`),
    probe: readNamed(out, str(reply['probe'], `${what}: probe`), 'json', `${what}: the probe`),
    params: obj(reply['params'], `${what}: params`),
  };
}
export interface Baked { inputs: string; grid: string; path: string }
export function bakeTimes(bin: string, out: string, doc: string, probe: string, times: number): Baked[] {
  const calls = Array.from({ length: times }, (_, i) => ({ call: 'light_inputs', doc, probe, time: i }));
  return runGpu(bin, out, calls).map((reply, i) => {
    const inputs = lightInputsOf(reply, out, `light_inputs of ${probe} at its time ${i}`);
    const grid = writeNamed(out, runLightJob(inputs.params, inputs.scene, inputs.probe), 'grid');
    return { inputs: inputs.key, grid: grid.sha, path: grid.path };
  });
}
export const bakeAssets = (bakes: Baked[]): Record<string, string> => Object.fromEntries(bakes.map((b) => [b.grid, b.path]));

export const HALL = {
  size: [320, 200] as [number, number],
  window: { x: [-1.5, 1.5] as [number, number], y: [1.5, 3.2] as [number, number], z: [6, 6.2] as [number, number] },
  elevation: 35,
  cam: { position: [4.5, 1.8, -5.5] as V3, target: [0, 1.5, 3] as V3, fov: 70, size: [320, 200] as [number, number] } as Pinhole,
};
export type Glazing = 'open' | 'glass' | 'glass_cast' | 'walled';
export function hallDoc(glazing: Glazing, id = `hall-${glazing}`): JsonObject {
  const wall = { material: 'wall' }; const w = HALL.window;
  const pane: Record<string, JsonObject> = {
    open: {},
    glass: { glass: material({ base_color: [1, 1, 1, 1], roughness: 0.02, transmission: 1, ior: 1.5 }), pane: box([3, 1.7, 0.02], [0, 2.35, 6.1], { material: 'glass' }) },
    glass_cast: { glass: material({ base_color: [1, 1, 1, 1], roughness: 0.02, transmission: 1, ior: 1.5, shadow: 'cast' }), pane: box([3, 1.7, 0.02], [0, 2.35, 6.1], { material: 'glass' }) },
    walled: { infill: box([3, 1.7, 0.2], [0, 2.35, 6.1], wall) },
  }[glazing];
  return sessionDoc(id, HALL.size, {
    cam: cameraOf(HALL.cam),
    sky: physicalSky({ fog: [0.6, 0.6, 0.6], fog_density: 0.04, fog_height: { top: 8, density: 0.08 }, shafts: { lights: 'key', steps: 24, resolution: 'half', phase: 0.3 } }),
    wall: matte(0.6),
    floor: box([10.4, 0.2, 12.4], [0, -0.1, 0], wall), ceiling: box([10.4, 0.2, 12.4], [0, 4.1, 0], wall),
    wall_w: box([0.2, 4.2, 12.4], [-5.1, 2, 0], wall), wall_e: box([0.2, 4.2, 12.4], [5.1, 2, 0], wall), wall_n: box([10.4, 4.2, 0.2], [0, 2, -6.1], wall),
    south_l: box([3.7, 4.2, 0.2], [-3.35, 2, 6.1], wall), south_r: box([3.7, 4.2, 0.2], [3.35, 2, 6.1], wall),
    south_low: box([3, w.y[0], 0.2], [0, w.y[0] / 2, 6.1], wall), south_high: box([3, 4.2 - w.y[1], 0.2], [0, (4.2 + w.y[1]) / 2, 6.1], wall),
    sun: sun(80_000, toward(HALL.elevation), { shadow: true }),
    ...pane,
  });
}
export const HALL_LOOK = look('filmic', 12);
export const HALL_SCALE = 1 / (1.2 * 2 ** 12);
export function sunlitInHall(p: V3, grow: number): boolean {
  const e = rad(HALL.elevation); const l: V3 = [0, Math.sin(e), Math.cos(e)]; const w = HALL.window;
  return w.z.every((z) => {
    const t = (z - p[2]) / l[2]; const x = p[0] + t * l[0]; const y = p[1] + t * l[1];
    return t > 0 && x > w.x[0] - grow && x < w.x[1] + grow && y > w.y[0] - grow && y < w.y[1] + grow;
  });
}

export const HOUSE = {
  size: [400, 250] as [number, number], fps: 1, look: look('filmic', 8),
  cam: { position: [-4.4, 2.2, 3.4] as V3, target: [-1.5, 0.3, -1.2] as V3, fov: 60, size: [400, 250] as [number, number] } as Pinhole,
  floorPoint: [-2.0, 0, -0.5] as V3,
  times: [10, 40] as const,
};
export function houseDuskDoc(opts: { times?: string[]; environment?: JsonObject; drift?: boolean; size?: [number, number]; id?: string } = {}): JsonObject {
  const h = 2.7; const wall = { material: 'wall' }; const floor = { material: 'floor' };
  const items: Record<string, JsonObject> = {
    cam: cameraOf(HOUSE.cam),
    sky: { kind: 'sky@1', params: { top: [0.2, 0.3, 0.6, 1], low: [0.6, 0.5, 0.4, 1], ambient_top: [0.3, 0.35, 0.45], ambient_low: [0.1, 0.08, 0.06], ...(opts.environment ? { environment: opts.environment } : {}) } },
    wall: matte(0.6), floor: matte(0.6), wood: matte(0.35), ground_mat: matte(0.25),
    shade_mat: matte(0.8, { emission: [1, 0.8, 0.55, 1], emission_strength: 6 }),
    glass: material({ base_color: [1, 1, 1, 1], roughness: 0.02, transmission: 1, ior: 1.5 }),
    ground: box([60, 0.2, 60], [0, -0.3, 0], { material: 'ground_mat' }),
    floor_l: box([5, 0.2, 8], [-2.5, -0.1, 0], floor), floor_r: box([5, 0.2, 8], [2.5, -0.1, 0], floor),
    roof: box([10.8, 0.2, 8.8], [0, h + 0.1, 0], wall),
    wall_w: box([0.2, h, 8.4], [-5.1, h / 2, 0], wall), wall_e: box([0.2, h, 8.4], [5.1, h / 2, 0], wall),
    wall_n: box([10.4, h, 0.2], [0, h / 2, -4.1], wall), wall_m: box([0.2, h, 8], [0, h / 2, 0], wall),
    wall_s1: box([1.7, h, 0.2], [-4.35, h / 2, 4], wall), wall_s2: box([3, h, 0.2], [0, h / 2, 4], wall), wall_s3: box([1.7, h, 0.2], [4.35, h / 2, 4], wall),
    sill_l: box([2, 0.9, 0.2], [-2.5, 0.45, 4], wall), sill_r: box([2, 0.9, 0.2], [2.5, 0.45, 4], wall),
    head_l: box([2, 0.6, 0.2], [-2.5, 2.4, 4], wall), head_r: box([2, 0.6, 0.2], [2.5, 2.4, 4], wall),
    pane_l: box([2, 1.2, 0.02], [-2.5, 1.5, 4], { material: 'glass' }), pane_r: box([2, 1.2, 0.02], [2.5, 1.5, 4], { material: 'glass' }),
    table_l: box([1.4, 0.75, 0.8], [-3.6, 0.375, -2], { material: 'wood' }), table_r: box([1.4, 0.75, 0.8], [3.6, 0.375, -2], { material: 'wood' }),
    shade_l: box([0.3, 0.3, 0.3], [-2.5, 2.2, 0], { material: 'shade_mat' }), shade_r: box([0.3, 0.3, 0.3], [2.5, 2.2, 0], { material: 'shade_mat' }),
    sun: { kind: 'light.sun@1', params: { illuminance: 30_000, color: [1, 0.9, 0.8], shadow: true }, at: { rot: [-30, 0, 0] } },
    lamp_l: point(0, [-2.5, 1.9, 0], { shadow: true, radius: 0.05, range: 9 }),
    lamp_r: point(0, [2.5, 1.9, 0], { shadow: true, radius: 0.05, range: 9 }),
    bounce: irradianceProbe([0, 1.35, 0], [10, 2.7, 8], { spacing: 1, bounces: 2, rays: 128, include: 'statics', bake: 'bake.dusk' }, { times: opts.times ?? HOUSE.times.map((t) => `${t}s`) }),
  };
  const list = [
    rampChannel('items/sun/at/rot/0', -30, 5, HOUSE.times[0], HOUSE.times[1]),
    rampChannel('items/lamp_l/params/power', 0, 800, HOUSE.times[0], HOUSE.times[1]),
    rampChannel('items/lamp_r/params/power', 0, 800, HOUSE.times[0], HOUSE.times[1]),
    ...(opts.drift ? [linearChannel('items/cam/params/position/0', -4.4, -3.4, 60)] : []),
  ];
  const statics = ['ground', 'floor_l', 'floor_r', 'roof', 'wall_w', 'wall_e', 'wall_n', 'wall_m', 'wall_s1', 'wall_s2', 'wall_s3', 'sill_l', 'sill_r', 'head_l', 'head_r', 'table_l', 'table_r'];
  return sessionDoc(opts.id ?? 'house-dusk', opts.size ?? HOUSE.size, items, { ...channels(list), collections: { statics: { members: statics } }, light_policy: { shadowed: { spots: 2, points: 2 } } });
}

export const COLORED = {
  size: [640, 400] as [number, number],
  low: { position: [0, 0.9, 2.2] as V3, target: [0.1, 0, -0.1] as V3, fov: 55, size: [640, 400] as [number, number] } as Pinhole,
  high: { position: [-0.25, 3.2, 2.0] as V3, target: [-0.25, 1.7, 0.25] as V3, fov: 30, size: [640, 400] as [number, number] } as Pinhole,
  sunLux: 10_000,
};
export const coloredSun = (): JsonObject => sun(COLORED.sunLux, toward(90), { shadow: true, shadow_far: 8 });
export const glassPane = (rgb: V3, extra: JsonObject = {}): JsonObject => material({ base_color: [...rgb, 1], roughness: 0.05, transmission: 1, ior: 1.5, shadow: 'colored', ...extra });
export function coloredStage(id: string, view: 'low' | 'high', items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return sessionDoc(id, COLORED.size, {
    cam: cameraOf(COLORED[view]), sky: DARK_SKY, white: matte(1),
    floor: box([6, 0.2, 6], [0, -0.1, 0], { material: 'white' }),
    sun: coloredSun(),
    ...items,
  }, extra);
}
