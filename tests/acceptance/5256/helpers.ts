import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const CRITERIA = {
  pool: '#5256.d8f99438',
  cube: '#5256.53afcba3',
  planted: '#5256.a14f7295',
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
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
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
const RUN_BIN_PREFIX = 'deep-5256-bin-run-';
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5256-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted = 'contact_counts_receiver';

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

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(tone_map: 'none' | 'filmic', exposure: number): JsonObject {
  return {
    id: `look-5256-${tone_map}-${exposure}`, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #5256 acceptance look.',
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
export const LUX_LOOK = look('none', Math.log2(1000 / 1.2));

export const AGENT = 'agent:sess-alpha';
export function sessionDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #5256 acceptance fixture.`, size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export const camera = (position: V3, target: V3, fov: number, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.01, far: 60, ...extra } });
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rho: number, extra: JsonObject = {}): JsonObject => material({ base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0, ...extra });
export const sun = (illuminance: number, rot: V3, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], ...params }, at: { rot } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const toward = (elevation: number): V3 => [-elevation, 0, 0];
export const CONTACT: JsonObject = { length: 0.3, samples: 16 };

export interface View3d {
  doc: string; look: JsonObject; size: [number, number]; frames?: number; capture?: number[]; targets?: string[]; cascades?: boolean;
}
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', frames: 1, capture: [0], ...(v as unknown as JsonObject) });

export interface ViewFrame { frame: number; raw: JsonObject; linear: string | null }
export function framesOf(reply: JsonObject, what: string): ViewFrame[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((v, i): ViewFrame => {
    const f = obj(v, `${what}: frames[${i}]`);
    const linear = f['linear'] === undefined || f['linear'] === null ? null : str(f['linear'], `${what}: frames[${i}].linear`);
    return { frame: num(f['frame'], `${what}: frames[${i}].frame`), raw: f, linear };
  });
}
export const only = (reply: JsonObject, what: string): ViewFrame => { const f = framesOf(reply, what); expect(f.length, `${what}: one frame`).toBe(1); return f[0]!; };

export function readNamed(out: string, hash: string | null, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Rgba { width: number; height: number; at: (x: number, y: number, c: number) => number }
export function linearOf(out: string, f: ViewFrame, size: [number, number], what: string): Rgba {
  const file = readNamed(out, f.linear, 'f32', `${what}: the linear target`);
  expect(file.length, `${what} holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y, c) => file.readFloatLE((y * size[0] + x) * 16 + c * 4) };
}

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const rad = (d: number): number => (d * Math.PI) / 180;
export function rotate(rot: V3, v: V3): V3 {
  const [cx, sx] = [Math.cos(rad(rot[0])), Math.sin(rad(rot[0]))];
  const [cy, sy] = [Math.cos(rad(rot[1])), Math.sin(rad(rot[1]))];
  const [cz, sz] = [Math.cos(rad(rot[2])), Math.sin(rad(rot[2]))];
  const x1: V3 = [v[0], cx * v[1] - sx * v[2], sx * v[1] + cx * v[2]];
  const y1: V3 = [cy * x1[0] + sy * x1[2], x1[1], -sy * x1[0] + cy * x1[2]];
  return [cz * y1[0] - sz * y1[1], sz * y1[0] + cz * y1[1], y1[2]];
}
export const towardSun = (rot: V3): V3 => scale(rotate(rot, [0, 0, -1]), -1);

export interface Pinhole { position: V3; target: V3; fov: number; size: [number, number] }
export const cameraOf = (p: Pinhole, extra: JsonObject = {}): JsonObject => camera(p.position, p.target, p.fov, extra);
function basis(cam: Pinhole): { f: V3; r: V3; u: V3; focal: number } {
  const f = unit(sub(cam.target, cam.position));
  const r = unit(cross(f, [0, 1, 0]));
  return { f, r, u: cross(r, f), focal: Math.max(...cam.size) / 2 / Math.tan(rad(cam.fov) / 2) };
}
export function rayAt(cam: Pinhole, sx: number, sy: number): V3 {
  const { f, r, u, focal } = basis(cam);
  return unit(add(add(f, scale(r, (sx - cam.size[0] / 2) / focal)), scale(u, -(sy - cam.size[1] / 2) / focal)));
}
export function project(cam: Pinhole, p: V3): [number, number] {
  const { f, r, u, focal } = basis(cam);
  const d = sub(p, cam.position); const z = dot(d, f);
  return [Math.floor(cam.size[0] / 2 + (focal * dot(d, r)) / z), Math.floor(cam.size[1] / 2 - (focal * dot(d, u)) / z)];
}
export const greenAt = (img: Rgba, cam: Pinhole, p: V3): number => { const [x, y] = project(cam, p); return img.at(x, y, 1); };

export const HOUSE = {
  size: [800, 500] as [number, number], rho: 0.6, sunRot: [-45, 20, 0] as V3, sun: 20_000,
  window: { x: [-3.5, -1.5] as [number, number], y: [0.9, 2.1] as [number, number], z: 4, thick: 0.1 },
};
export function houseDayDoc(opts: { contact: boolean; cam: JsonObject; sky: JsonObject }): JsonObject {
  const h = 2.7; const wall = { material: 'wall' }; const floor = { material: 'floor' };
  const items: Record<string, JsonObject> = {
    cam: opts.cam,
    sky: opts.sky,
    wall: matte(HOUSE.rho), floor: matte(HOUSE.rho), wood: matte(0.35), ground_mat: matte(0.25),
    shade_mat: matte(0.8, { emission: [1, 0.8, 0.55, 1], emission_strength: 0 }),
    glass: material({ base_color: [1, 1, 1, 1], roughness: 0.02, transmission: 1, ior: 1.5, shadow: 'auto' }),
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
    sun: sun(HOUSE.sun, HOUSE.sunRot, { shadow: true, cascades: 3 }),
  };
  const collections: JsonObject = {
    living: { members: ['floor_l', 'wall_w', 'wall_m', 'wall_s1', 'sill_l', 'head_l', 'table_l'] },
    furniture_l: { members: ['table_l'] }, furniture_r: { members: ['table_r'] },
  };
  return sessionDoc(`house-day-contact-${opts.contact ? 'on' : 'off'}`, HOUSE.size, items, {
    collections, light_policy: { soft: { method: 'pcss' }, ...(opts.contact ? { contact: CONTACT } : {}), shadowed: { spots: 2, points: 2 } },
  });
}
export function inSunPool(p: V3, l: V3, margin: number): boolean {
  const w = HOUSE.window;
  return [w.z - w.thick, w.z + w.thick].every((z) => {
    const t = (z - p[2]) / l[2]; const x = p[0] + t * l[0]; const y = p[1] + t * l[1];
    return t > 0 && x > w.x[0] + margin && x < w.x[1] - margin && y > w.y[0] + margin && y < w.y[1] - margin;
  });
}
