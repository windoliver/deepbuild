import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #4858.4597e157',
  2: 'AC2 #4858.d28ba55c',
} as const;

export type Method = 'pcf' | 'pcss';
export const METHODS: readonly Method[] = ['pcf', 'pcss'];

function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(typeof value === 'object' && value !== null && !Array.isArray(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonValue[];
}
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly RegExp[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => name.test(f)), `${what}: a failure names ${String(name)}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

function inconclusive(reason: string): never {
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
const RUN_BIN_PREFIX = 'deep-4858-bin-run-';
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4858-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted = 'sun_shadow_acne' | 'sun_shadow_dropped_at_grazing';

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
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
export function onlyFrame(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const frames = arr(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame`).toBe(1);
  return obj(frames[0], `${what}: frames[0]`);
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
function look(tone_map: 'none' | 'filmic', exposure: number): JsonObject {
  return {
    id: `look-4858-${tone_map}`, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4858 acceptance look.',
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
const FILMIC_LOOK = look('filmic', 14);
const PLAIN_LOOK = look('none', -Math.log2(1.2));

const AGENT = 'agent:sess-alpha';
function sceneDoc(id: string, method: Method, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4858 acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '1s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } },
    light_policy: { soft: { method } }, items: withIds,
  };
}

export const SIZE: [number, number] = [320, 180];
const EYE: V3 = [0, 2, -14];
const LOOK_AT: V3 = [0, 1.5, 30];
const FOV = 65;
export const GROUND_HALF = 300;
const GROUND_RHO = 0.2;

const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
const matte = (rho: number): JsonObject => ({ kind: 'material@1', params: { base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0 } });
const camera = (): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position: EYE, target: LOOK_AT, fov: FOV, near: 0.1, far: 400 } });
const physicalSky = (): JsonObject => ({ kind: 'sky@1', params: { atmosphere: 'physical', sun: 'sun' } });
const ambientSky = (ambient: number): JsonObject => ({ kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [ambient, ambient, ambient], ambient_low: [ambient, ambient, ambient] } });
const keySun = (elevation: number, illuminance: number, shadow: boolean): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow }, at: { rot: [-elevation, 0, 0] } });
export const toSun = (elevation: number): V3 => { const e = (elevation * Math.PI) / 180; return [0, Math.sin(e), Math.cos(e)]; };
const ground = (): JsonObject => box([2 * GROUND_HALF, 0.2, 2 * GROUND_HALF], [0, -0.1, 0], { material: 'grass' });

const PROBE_SUN = 100_000;
export function openGroundDoc(method: Method, elevation: number, shadow: boolean): JsonObject {
  return sceneDoc(`open-ground-${method}-${elevation}-${shadow ? 'shadow' : 'noshadow'}`, method, {
    cam: camera(), sky: physicalSky(), grass: matte(GROUND_RHO), ground: ground(), sun: keySun(elevation, PROBE_SUN, shadow),
  });
}
export const view3dFinalCall = (doc: string): JsonObject => ({ call: 'view3d', doc, look: FILMIC_LOOK, size: SIZE, frames: 1, capture: [0], targets: ['final'] });

const SUN_ON_GROUND = 0.4;
const SKY_AMBIENT = 0.1;
export const sunIlluminance = (elevation: number): number => (SUN_ON_GROUND * Math.PI) / GROUND_RHO / Math.sin((elevation * Math.PI) / 180);
export interface Standing { size: V3; pos: V3 }
export function groundWithBoxDoc(method: Method, elevation: number, illuminance: number, standing: Standing): JsonObject {
  return sceneDoc(`ground-box-${method}-${elevation}-${illuminance > 0 ? 'sun' : 'nosun'}`, method, {
    cam: camera(), sky: ambientSky(SKY_AMBIENT), grass: matte(GROUND_RHO), ground: ground(),
    block: box(standing.size, standing.pos, { material: 'grass' }),
    sun: keySun(elevation, illuminance, true),
  });
}
export const view3dLinearCall = (doc: string): JsonObject => ({ call: 'view3d', doc, look: PLAIN_LOOK, size: SIZE, frames: 1, capture: [0], targets: ['linear'] });

export interface Image { width: number; height: number; at: (x: number, y: number, c: number) => number }
function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what} is written, named by a SHA-256, got ${shown(hash)}`).toBe(true);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export function readFinal(out: string, frame: JsonObject, what: string): Image {
  const png = decodePngRgb(readNamed(out, frame['final'], 'png', `${what}: the final target`));
  expect([png.width, png.height], `${what}: the final target's size`).toEqual(SIZE);
  return { width: png.width, height: png.height, at: (x, y, c) => png.rgb[(y * png.width + x) * 3 + c]! };
}
export function readLinear(out: string, frame: JsonObject, what: string): Image {
  const file = readNamed(out, frame['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${SIZE[0]} × ${SIZE[1]} f32 RGBA pixels`).toBe(SIZE[0] * SIZE[1] * 16);
  return { width: SIZE[0], height: SIZE[1], at: (x, y, c) => file.readFloatLE((y * SIZE[0] + x) * 16 + c * 4) };
}
function decodePngRgb(file: Buffer): { width: number; height: number; rgb: Uint8Array } {
  let at = 8; let width = 0; let height = 0; let color = 0; const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!; } else if (type === 'IDAT') data.push(body); else if (type === 'IEND') break;
    at += 12 + len;
  }
  const ch = color === 6 ? 4 : 3; const stride = width * ch; const raw = inflateSync(Buffer.concat(data));
  const outRgb = new Uint8Array(width * height * 3); let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!; const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch]! : 0; const b = prev[i]!; const c = i >= ch ? prev[i - ch]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      line[i] = (line[i]! + pred) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) outRgb[(y * width + x) * 3 + k] = line[x * ch + k]!;
    prev = line;
  }
  return { width, height, rgb: outRgb };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export function groundPointAt(x: number, y: number): V3 | null {
  const forward = unit(sub(LOOK_AT, EYE));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const t = Math.tan((FOV * Math.PI) / 360);
  const aspect = SIZE[0] / SIZE[1];
  const u = (x / SIZE[0]) * 2 - 1;
  const v = 1 - (y / SIZE[1]) * 2;
  const dir = unit([0, 1, 2].map((i) => forward[i]! + right[i]! * u * t * aspect + up[i]! * v * t) as V3);
  if (dir[1] >= 0) return null;
  const k = -EYE[1] / dir[1];
  return [EYE[0] + dir[0] * k, 0, EYE[2] + dir[2] * k];
}
export const groundDistance = (p: V3): number => Math.hypot(p[0] - EYE[0], p[2] - EYE[2]);
