import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #487.a86a7ef7',
  2: 'AC2 #487.06fb5242',
  3: 'AC3 #487.291d31a7',
  4: 'AC4 #487.ab04ad11',
  5: 'AC5 #487.810039ce',
} as const;

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const shown = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value, 600)}`).toBe(true);
  return value as JsonValue[];
}
export const objs = (v: JsonValue | undefined, what: string): JsonObject[] => arr(v, what).map((x, i) => obj(x, `${what}[${i}]`));
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value, 200)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value, 600)}`).toBe('string');
  return value as string;
}
export function rgb(value: JsonValue | undefined, what: string): V3 {
  const a = arr(value, what).map((v, i) => num(v, `${what}[${i}]`));
  expect(a.length, `${what} holds three channels`).toBe(3);
  return a as V3;
}
export const mentions = (v: JsonValue | undefined, needle: string): boolean => (JSON.stringify(v) ?? '').includes(needle);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;
export const luminance = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
export const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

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
export function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetOf = (root: string): string => (process.env['CARGO_TARGET_DIR'] ? resolve(root, process.env['CARGO_TARGET_DIR']) : join(root, 'target'));
function leasedCargo(root: string, args: string[], extra: NodeJS.ProcessEnv = {}): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', ...extra };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|scripts\/lease|throttle/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
const RUN_PREFIX = 'deep-487-bin-run-';
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function clearDeadRunBuilds(): void {
  for (const name of readdirSync(tmpdir())) {
    const pid = Number(name.slice(RUN_PREFIX.length));
    if (name.startsWith(RUN_PREFIX) && Number.isInteger(pid) && !alive(pid)) rmSync(join(tmpdir(), name), { recursive: true, force: true });
  }
}
function useBinary(name: string, args: string[]): () => string {
  const shared = join(tmpdir(), `${RUN_PREFIX}${process.ppid}`);
  const bin = join(shared, exe(name));
  let error = '';
  beforeAll(() => {
    if (existsSync(bin)) return;
    clearDeadRunBuilds();
    error = leasedCargo(REPO, args);
    if (error !== '') return;
    mkdirSync(shared, { recursive: true });
    copyFileSync(join(targetOf(REPO), 'debug', exe(name)), `${bin}.part`);
    renameSync(`${bin}.part`, bin);
  }, TIMEOUT);
  return () => {
    expect(error, `the binary builds: cargo ${args.join(' ')}`).toBe('');
    return bin;
  };
}
const GPU_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
const SHOW_ARGS = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
export const useGpu = (): (() => string) => useBinary('deep-gpu', GPU_ARGS);
export const useShow = (): (() => string) => useBinary('deep-show', SHOW_ARGS);
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-487-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const cleanGitEnv = (): NodeJS.ProcessEnv => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return env;
};
export const mergeBase = (): string => execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: cleanGitEnv() }).trim();
function baseCheckout(sha: string): string {
  const dir = join(REPO, 'target', 'acceptance-487-base', sha.slice(0, 12));
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO, env: cleanGitEnv() });
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  return dir;
}
let base: { sha: string; bin: string } | null = null;
export function baseGpu(): { sha: string; bin: string } {
  if (base) return base;
  const sha = mergeBase();
  const root = baseCheckout(sha);
  const target = join(root, 'target');
  const error = leasedCargo(root, GPU_ARGS, { CARGO_TARGET_DIR: target });
  expect(error, `the merge base ${sha.slice(0, 12)}'s deep-gpu builds in its own export`).toBe('');
  const bin = join(root, exe('deep-gpu-base'));
  copyFileSync(join(target, 'debug', exe('deep-gpu')), bin);
  base = { sha, bin };
  return base;
}

export type Planted = 'normalize_by_max' | 'cull_ignores_offset_max' | 'ids_without_offset';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], `${name}: replies`);
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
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
export function frames(reply: JsonObject, what: string): JsonObject[] {
  answered(reply, what);
  return objs(reply['frames'], `${what}: frames`);
}
export function only(reply: JsonObject, what: string): JsonObject {
  const f = frames(reply, what);
  expect(f.length, `${what}: one frame`).toBe(1);
  return f[0]!;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(tone_map: 'none' | 'filmic', exposure: number): JsonObject {
  return {
    id: `look-487-${tone_map}-${exposure}`, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #487 acceptance look.',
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

export const WRITER = 'agent:sess-487';
export function sessionDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #487 acceptance fixture.`, size, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const camera = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 200 } });
export const ortho = (target: V3, viewWidth: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [target[0], target[1], target[2] + 20], target, view_width: viewWidth, near: 0.1, far: 100 } });
export function orthoPixel(target: V3, viewWidth: number, size: Size, p: readonly [number, number]): [number, number] {
  const k = size[0] / viewWidth;
  return [size[0] / 2 + (p[0] - target[0]) * k, size[1] / 2 - (p[1] - target[1]) * k];
}
export function orthoWorld(target: V3, viewWidth: number, size: Size, px: number, py: number): [number, number] {
  const k = size[0] / viewWidth;
  return [(px + 0.5 - size[0] / 2) / k + target[0], (size[1] / 2 - py - 0.5) / k + target[1]];
}
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rho: number, extra: JsonObject = {}): JsonObject => material({ base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0, ...extra });
export const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
export const sun = (illuminance: number, rot: V3, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], ...params }, at: { rot } });
export const spot = (power: number, pos: V3, rot: V3, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.spot@1', params: { power, color: [1, 1, 1], ...params }, at: { pos, rot } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const DUSK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0.05, 0.08, 0.16, 1], low: [0.2, 0.22, 0.26, 1], ambient_top: [0.2, 0.25, 0.35], ambient_low: [0.1, 0.1, 0.1] } };

export const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
export const vec3 = (value: V3): JsonObject => step('const@1', { value, type: 'vec3' });
export const f32 = (value: number): JsonObject => step('const@1', { value, type: 'f32' });
export function operator(about: string, steps: JsonObject, outputs: JsonObject, params: JsonObject = {}): JsonObject {
  return { kind: 'gpu.material@1', params: { kind: 'material', origin: 'composed', about, inputs: {}, steps, outputs, cost: { ns_per_px: 50 }, ...params } };
}
export const TAU = 2 * Math.PI;

export const STAR = { size: 256, rays: 10, cover: 0.4 };
export function starPng(): Buffer {
  const n = STAR.size; const period = TAU / STAR.rays;
  return encodePng(n, n, (x, y) => {
    const a = Math.atan2(n / 2 - (y + 0.5), x + 0.5 - n / 2);
    const k = ((a % period) + period) % period;
    return k < STAR.cover * period ? [255, 255, 255] : [0, 0, 0];
  });
}
export function starFunction(sha: string): JsonObject {
  return {
    kind: 'gpu.material@1',
    params: {
      kind: 'material', origin: 'composed', about: 'A ten-ray star gobo: the image sampled at the light\'s uv.',
      inputs: { star: { type: 'texture', from: { texture: sha } } },
      steps: {
        s: step('sample@1', { tex: 'star', uv: 'uv' }),
        r: step('split@1', { x: 's', pick: 'x' }), g: step('split@1', { x: 's', pick: 'y' }), b: step('split@1', { x: 's', pick: 'z' }),
        c: step('compose@1', { x: 'r', y: 'g', z: 'b' }),
      },
      outputs: { filter: 'c' }, cost: { ns_per_px: 50 },
    },
  };
}
export const PULSE_FUNCTION = operator('A filter of 0.5 + 0.5 × sin(2π t) in every direction.', {
  tt: step('t@1'), w: step('mul@1', { a: 'tt', b: TAU }), s: step('sin@1', { x: 'w' }), h: step('mul@1', { a: 's', b: 0.5 }), f: step('add@1', { a: 'h', b: 0.5 }),
  c: step('compose@1', { x: 'f', y: 'f', z: 'f' }),
}, { filter: 'c' });
export const PAN_FUNCTION = operator('Six bright rays that sweep around the cone, one turn every six seconds, at a constant mean.', {
  ux: step('split@1', { x: 'uv', pick: 'x' }), uy: step('split@1', { x: 'uv', pick: 'y' }),
  dx: step('sub@1', { a: 'ux', b: 0.5 }), dy: step('sub@1', { a: 'uy', b: 0.5 }), az: step('atan2@1', { y: 'dy', x: 'dx' }),
  rays: step('mul@1', { a: 'az', b: 6 }), tt: step('t@1'), sweep: step('mul@1', { a: 'tt', b: TAU }), ph: step('add@1', { a: 'rays', b: 'sweep' }),
  s: step('sin@1', { x: 'ph' }), h: step('mul@1', { a: 's', b: 0.5 }), f: step('add@1', { a: 'h', b: 0.5 }), c: step('compose@1', { x: 'f', y: 'f', z: 'f' }),
}, { filter: 'c' });

export const WALL = { size: [400, 400] as Size, target: [0, 0, 0] as V3, width: 3, power: 800, distance: 1 };
export function wallDoc(id: string, light: JsonObject, extra: Record<string, JsonObject> = {}, lightId = 'gobo_spot'): JsonObject {
  return sessionDoc(id, WALL.size, {
    cam: ortho(WALL.target, WALL.width), sky: DARK_SKY, plaster: matte(0.8),
    wall: box([4, 4, 0.1], [0, 0, -0.05], 'plaster'),
    ...extra,
    [lightId]: light,
  });
}
export const wallSpot = (params: JsonObject = {}): JsonObject =>
  spot(WALL.power, [0, 0, WALL.distance], [0, 0, 0], { inner: 44, outer: 45, range: 1000, ...params });

export interface Sample { t: number; mean: V3; ms: number }
export interface Normalized { light: string; function: string; normalize: string; emitted: number; samples: Sample[]; raw: JsonObject }
export function lightFunctionsOf(frame: JsonObject, what: string): Normalized[] {
  return objs(frame['light_functions'], `${what}: the frame's light_functions report`).map((r, i) => ({
    light: str(r['light'], `${what}: light_functions[${i}].light`), function: str(r['function'], `${what}: light_functions[${i}].function`),
    normalize: str(r['normalize'], `${what}: light_functions[${i}].normalize`), emitted: num(r['emitted_lm'], `${what}: light_functions[${i}].emitted_lm`),
    samples: objs(r['samples'], `${what}: light_functions[${i}].samples`).map((s, k) => ({
      t: num(s['t'], `${what}: samples[${k}].t`), mean: rgb(s['mean'], `${what}: samples[${k}].mean`), ms: num(s['ms'], `${what}: samples[${k}].ms`),
    })),
    raw: r,
  }));
}
export function normalizedOf(frame: JsonObject, light: string, what: string): Normalized {
  const row = lightFunctionsOf(frame, what).find((r) => r.light === light);
  expect(row, `${what}: the light_functions report has a row for ${light}`).toBeDefined();
  return row!;
}

export interface Linear { width: number; height: number; at: (x: number, y: number, c: number) => number }
export function readLinear(out: string, frame: JsonObject, size: Size, what: string): Linear {
  const file = readNamed(out, frame['linear'], 'f32', `${what}'s linear target`);
  expect(file.length, `${what}'s linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y, c) => file.readFloatLE((y * size[0] + x) * 16 + c * 4) };
}
export function meanLuminance(l: Linear): number {
  let sum = 0;
  for (let y = 0; y < l.height; y++) for (let x = 0; x < l.width; x++) sum += luminance([l.at(x, y, 0), l.at(x, y, 1), l.at(x, y, 2)]);
  return sum / (l.width * l.height);
}

export interface Image { width: number; height: number; rgba: Uint8Array; channels: number }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  let at = 8; let width = 0; let height = 0; let color = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!; } else if (type === 'IDAT') data.push(body); else if (type === 'IEND') break;
    at += 12 + len;
  }
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      line[i] = (line[i]! + pred) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba, channels };
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer): number { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  const tb = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb));
  return Buffer.concat([len, tb, crc]);
}
export function encodePng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 3 + 1) + 1 + x * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export interface Ids { width: number; height: number; at: (x: number, y: number) => string | null; count: Map<string, number> }
export function readIds(out: string, frame: JsonObject, what: string): Ids {
  const png = decodePng(readNamed(out, frame['ids'], 'png', `${what}'s object-ID target`));
  const picks = new Map(Object.entries(obj(frame['picks'], `${what}: the frame's picks`)).map(([k, id]) => [Number(k), str(id, `${what}: picks[${k}]`)]));
  const items: (string | null)[] = new Array<string | null>(png.width * png.height);
  const count = new Map<string, number>();
  for (let i = 0; i < items.length; i++) {
    const o = i * 4;
    const pick = (png.rgba[o]! + png.rgba[o + 1]! * 256 + png.rgba[o + 2]! * 65_536 + png.rgba[o + 3]! * 16_777_216) >>> 0;
    const id = pick === 0 ? null : picks.get(pick) ?? `unknown:${pick}`;
    items[i] = id;
    if (id) count.set(id, (count.get(id) ?? 0) + 1);
  }
  return { width: png.width, height: png.height, count, at: (x, y) => (x < 0 || y < 0 || x >= png.width || y >= png.height ? null : items[Math.floor(y) * png.width + Math.floor(x)]!) };
}

export const GRASS = { size: [400, 300] as Size, target: [0, 0.5, 0] as V3, width: 2, blade: [0.04, 1, 0.04] as V3, offsetMax: 0.3 };
export function swayOperator(about: string, tip: number, opts: { offsetMax?: number | null; hole?: [number, number]; color?: V3 } = {}): JsonObject {
  const steps: JsonObject = {
    pv: step('position@1', { space: 'world' }), yv: step('split@1', { x: 'pv', pick: 'y' }), sx: step('mul@1', { a: 'yv', b: tip }),
    zero: f32(0), o: step('compose@1', { x: 'sx', y: 'zero', z: 'zero' }), c: vec3(opts.color ?? [0.25, 0.55, 0.15]),
  };
  if (opts.hole) {
    Object.assign(steps, {
      pf: step('position@1', { space: 'world' }), yf: step('split@1', { x: 'pf', pick: 'y' }),
      above: step('gt@1', { a: 'yf', b: opts.hole[0] }), below: step('lt@1', { a: 'yf', b: opts.hole[1] }),
      band: step('and@1', { a: 'above', b: 'below' }), cut: step('discard_if@1', { cond: 'band' }),
    });
  }
  const offsetMax = opts.offsetMax === undefined ? GRASS.offsetMax : opts.offsetMax;
  return operator(about, steps, { vertex_offset: 'o', base_color: 'c' }, offsetMax === null ? {} : { offset_max: offsetMax });
}
export const blade = (x: number, mat: string, z = 0, size: V3 = GRASS.blade): JsonObject => box(size, [x, size[1] / 2, z], mat);
export const swayMaterial = (op: string): JsonObject => material({ base_color: [0.3, 0.6, 0.2, 1], roughness: 0.8, op });
export function grassDoc(id: string, items: Record<string, JsonObject>): JsonObject {
  return sessionDoc(id, GRASS.size, {
    cam: ortho(GRASS.target, GRASS.width), sky: DUSK_SKY, sun: sun(30_000, [-40, 30, 0]), backing: matte(0.5),
    backdrop: box([6, 3, 0.1], [0, 0.5, -1], 'backing'),
    ...items,
  });
}

export interface View3d {
  doc: string; size: Size; look?: JsonObject; frames?: number; fps?: number; from?: number; capture?: number[] | 'every'; targets?: string[];
  assets?: Record<string, string>; light_functions?: boolean; clicks?: { frame: number; at: [number, number] }[]; hit?: JsonObject;
  timings?: boolean; counts?: boolean;
}
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', look: PLAIN_LOOK, frames: 1, capture: [0], ...(v as unknown as JsonObject) });

export const CEL_LIGHT: JsonObject = {
  steps: {
    ndl: step('dot@1', { a: 'n', b: 'l' }), facing: step('max@1', { a: 'ndl', b: 0 }), shaded: step('mul@1', { a: 'facing', b: 'shadow' }),
    thrice: step('mul@1', { a: 'shaded', b: 3 }), floored: step('floor@1', { x: 'thrice' }), band: step('min@1', { a: 'floored', b: 2 }),
    halved: step('mul@1', { a: 'band', b: 0.5 }), tint: step('mul@1', { a: 'base_color', b: 'radiance' }), out: step('mul@1', { a: 'tint', b: 'halved' }),
  },
  outputs: { radiance: 'out' },
};
export const HD: Size = [1920, 1080];
export const HOUSE_LOOK = look('filmic', 1.5);
export function houseDoc(cel: boolean): JsonObject {
  const h = 2.7; const wall = 'wall'; const floor = 'floor';
  const m = (params: JsonObject): JsonObject => material(cel ? { ...params, op: 'cel' } : params);
  const items: Record<string, JsonObject> = {
    cam: camera([9.5, 4.2, 14], [0, 1.1, 0], 40),
    sky: { kind: 'sky@1', params: { top: [0.01, 0.015, 0.05, 1], low: [0.03, 0.04, 0.09, 1], ambient_top: [0.05, 0.07, 0.14], ambient_low: [0.02, 0.02, 0.03] } },
    wall: m({ base_color: [0.6, 0.58, 0.55, 1], roughness: 0.55 }), floor: m({ base_color: [0.55, 0.5, 0.45, 1], roughness: 0.45 }),
    wood: m({ base_color: [0.35, 0.24, 0.16, 1], roughness: 0.4 }), ground_mat: m({ base_color: [0.25, 0.27, 0.22, 1], roughness: 0.8 }),
    shade_mat: m({ base_color: [0.8, 0.8, 0.8, 1], roughness: 0.6, emission: [1, 0.8, 0.55, 1], emission_strength: 6 }),
    glass: m({ base_color: [1, 1, 1, 1], roughness: 0.02, transmission: 1, ior: 1.5, shadow: 'auto' }),
    ground: box([60, 0.2, 60], [0, -0.3, 0], 'ground_mat'),
    floor_l: box([5, 0.2, 8], [-2.5, -0.1, 0], floor), floor_r: box([5, 0.2, 8], [2.5, -0.1, 0], floor),
    roof: box([10.8, 0.2, 8.8], [0, h + 0.1, 0], wall),
    wall_w: box([0.2, h, 8.4], [-5.1, h / 2, 0], wall), wall_e: box([0.2, h, 8.4], [5.1, h / 2, 0], wall),
    wall_n: box([10.4, h, 0.2], [0, h / 2, -4.1], wall), wall_m: box([0.2, h, 8], [0, h / 2, 0], wall),
    wall_s1: box([1.7, h, 0.2], [-4.35, h / 2, 4], wall), wall_s2: box([3, h, 0.2], [0, h / 2, 4], wall), wall_s3: box([1.7, h, 0.2], [4.35, h / 2, 4], wall),
    sill_l: box([2, 0.9, 0.2], [-2.5, 0.45, 4], wall), sill_r: box([2, 0.9, 0.2], [2.5, 0.45, 4], wall),
    head_l: box([2, 0.6, 0.2], [-2.5, 2.4, 4], wall), head_r: box([2, 0.6, 0.2], [2.5, 2.4, 4], wall),
    pane_l: box([2, 1.2, 0.02], [-2.5, 1.5, 4], 'glass'), pane_r: box([2, 1.2, 0.02], [2.5, 1.5, 4], 'glass'),
    table_l: box([1.4, 0.75, 0.8], [-3.6, 0.375, -2], 'wood'), table_r: box([1.4, 0.75, 0.8], [3.6, 0.375, -2], 'wood'),
    shade_l: box([0.3, 0.3, 0.3], [-2.5, 2.2, 0], 'shade_mat'), shade_r: box([0.3, 0.3, 0.3], [2.5, 2.2, 0], 'shade_mat'),
    lamp_l: { kind: 'light.point@1', params: { power: 900, color: [1, 1, 1], shadow: true, casters: 'furniture_l', radius: 0.05, range: 9 }, at: { pos: [-2.5, 1.9, 0] } },
    lamp_r: { kind: 'light.point@1', params: { power: 900, color: [1, 1, 1], shadow: true, casters: 'furniture_r', radius: 0.05, range: 9 }, at: { pos: [2.5, 1.9, 0] } },
    down_l: spot(1500, [-3.6, 2.6, -2], [-90, 0, 0], { shadow: true, inner: 25, outer: 35, range: 6 }),
    down_r: spot(1500, [3.6, 2.6, -2], [-90, 0, 0], { shadow: true, inner: 25, outer: 35, range: 6 }),
    wash: { kind: 'light.point@1', params: { power: 300, color: [1, 1, 1], receivers: 'living', range: 8 }, at: { pos: [-4.6, 2.3, 2] } },
  };
  if (cel) items['cel'] = { kind: 'gpu.material@1', params: { origin: 'composed', about: 'Three cel bands under the scene\'s lights.', inputs: {}, steps: {}, outputs: {}, cost: { ns_per_px: 50 }, light: CEL_LIGHT, ambient: 'core.ambient@1' } };
  const collections: JsonObject = {
    living: { members: ['floor_l', 'wall_w', 'wall_m', 'wall_s1', 'sill_l', 'head_l', 'table_l'] },
    furniture_l: { members: ['table_l'] }, furniture_r: { members: ['table_r'] },
  };
  const doc = sessionDoc(cel ? 'house-cel' : 'house-default', HD, items, {
    collections, light_policy: { soft: { method: 'pcss' }, contact: { length: 0.3, samples: 16 }, shadowed: { spots: 2, points: 2 } },
  });
  if (!cel) doc['requires'] = { modules: { scene3d: '^1' } };
  return doc;
}

export interface Load { start: number; end: number }
export interface Readings { runs: number[]; loads: Load[]; idle: (number | null)[]; others: JsonObject[] }
interface Bench {
  fingerprint(): JsonObject;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: JsonObject; loads: Load[]; idle: (number | null)[]; others: JsonObject[] }): JsonObject;
}
interface Throttle { gpuMark(): unknown; gpuOthersSince(mark: unknown): JsonObject }
const bench = (): Promise<Bench> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Bench>;
const throttle = (): Promise<Throttle> => import(join(REPO, 'scripts', 'throttle.mjs')) as Promise<Throttle>;
export async function readRuns(count: number, run: (k: number) => number): Promise<Readings> {
  const { idleMark, idleSince } = await bench();
  const { gpuMark, gpuOthersSince } = await throttle();
  const r: Readings = { runs: [], loads: [], idle: [], others: [] };
  for (let k = 0; k < count; k++) {
    const start = loadavg()[0]!;
    const idle = idleMark(); const gpu = gpuMark();
    r.runs.push(run(k));
    r.idle.push(idleSince(idle)); r.others.push(gpuOthersSince(gpu));
    r.loads.push({ start, end: loadavg()[0]! });
  }
  return r;
}
export async function judge(limit: number, r: Readings): Promise<JsonObject> {
  const { fingerprint, judgeLimit } = await bench();
  return judgeLimit({ limit, runs: r.runs, fingerprint: fingerprint(), loads: r.loads, idle: r.idle, others: r.others });
}
export const shownReadings = (r: Readings): string =>
  `runs ${r.runs.map((x) => x.toFixed(4)).join(', ')}; idle ${JSON.stringify(r.idle)} thousandths of a core; one-minute loads ${r.loads.map(({ start, end }) => `${start.toFixed(1)}→${end.toFixed(1)}`).join(', ')}`;

const SESSION = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: grass', process: { pid: 4100, start: 1_000 } } as const;
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
export const AUDIT_DOC = '01JB487D000000000000000001';
export const AUDIT_CLAIM = 'claim:01JB487C000000000000000001';
export const AUDIT_REQ = 'req:01JB487Q000000000000000001';
export function auditScenario(evidence: string, document: JsonObject, check: JsonObject): JsonObject {
  return {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: { ...SESSION.process } } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [AUDIT_DOC]: { panel: 'main', document } },
    claims: { [AUDIT_CLAIM]: { session: SESSION.id, deliverables: [AUDIT_DOC], requirements: [{ id: AUDIT_REQ, check }] } },
    calls: [{ call: 'verdict', claim: AUDIT_CLAIM }],
  };
}
export function storedScene(title: string, items: Record<string, JsonObject>): JsonObject {
  const out: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(k++).padStart(4, '0')}`, layer: 'alpha-main', ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #487 acceptance fixture.`, size: [640, 480],
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { 'alpha-main': { writer: `agent:${SESSION.thread}`, title: SESSION.name, order: 'a0' } }, items: out,
  };
}
export function runShow(bin: string, scenario: JsonObject): JsonObject {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`deep-show run: ${r.error.message}`);
  expect(timedOut, 'deep-show run finished within its timeout').toBe(false);
  expect(r.status, `deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run: one output line per input line').toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-show run: the answer');
  expect(out['ok'], `deep-show run refused the scenario: ${shown(out, 3000)}`).toBe(true);
  return objs(out['replies'], 'deep-show run: replies')[0]!;
}
export interface AuditIssue { code: string; severity: string; ids: string[]; raw: JsonObject }
export function auditRow(verdict: JsonObject, what: string): { result: string; issues: AuditIssue[]; raw: JsonObject } {
  const rows = Array.isArray(verdict['requirements']) ? verdict['requirements'].filter(isObject) : [];
  const raw = rows.find((r) => r['id'] === AUDIT_REQ);
  expect(raw, `${what}: the verdict has a row for its requirement: ${shown(verdict)}`).toBeDefined();
  const issues = (Array.isArray(raw!['issues']) ? raw!['issues'] : []).map((x, i) => {
    const o = obj(x, `${what}: issues[${i}]`);
    const idsField = o['ids'] ?? (isObject(o['actual']) ? o['actual']['ids'] : undefined);
    const ids = Array.isArray(idsField) ? [...new Set(idsField.filter((v): v is string => typeof v === 'string').map((s) => s.split('#')[0]!))].sort() : [];
    return { code: String(o['code']), severity: String(o['severity']), ids, raw: o };
  });
  return { result: String(raw!['result']), issues, raw: raw! };
}
