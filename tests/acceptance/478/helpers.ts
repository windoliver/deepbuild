import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #478.658f6aa3',
  2: 'AC2 #478.cdfe8b91',
  3: 'AC3 #478.5548c031',
  4: 'AC4 #478.3f83028a',
  5: 'AC5 #478.5578e1b3',
  6: 'AC6 #478.0e0163f1',
  7: 'AC7 #478.e62ef25c',
  8: 'AC8 #478.25034a2e',
  9: 'AC9 #478.cd1c9008',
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
export const fmt = (v: readonly number[]): string => v.map((x) => x.toPrecision(5)).join(', ');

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
export async function requireReferenceMac(): Promise<string> {
  requireMetal();
  const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout?.trim() ?? '';
  const { references } = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { references: { model: string; name: string }[] };
  const mac = references.find((r) => r.model === model);
  if (!mac) inconclusive(`this criterion is read on a reference Mac (${references.map((r) => r.name).join(', ')}); this machine's hw.model is ${JSON.stringify(model)}`);
  return mac.name;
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
const RUN_BIN_PREFIX = 'deep-478-bin-run-';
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-478-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted = 'froxel_jitter_by_frame_count' | 'froxels_take_background_fog' | 'froxel_nearest_cell' | 'froxel_nearest_slice';

function spawnGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject {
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
  return obj(lines[0], `${name}: the answer`);
}
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const answer = spawnGpu(bin, out, calls, planted);
  expect(answer['ok'], `deep-gpu run${planted ? ` --planted ${planted}` : ''} refused the scenario: ${shown(answer)}`).toBe(true);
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
export function refusalNames(reply: JsonObject, id: string): boolean {
  const text = Object.entries(reply).filter(([k]) => k !== 'code').map(([, v]) => JSON.stringify(v)).join(' ');
  return new RegExp(`(^|[^A-Za-z0-9_-])${id}([^A-Za-z0-9_-]|$)`).test(text);
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(tone_map: 'none' | 'filmic', exposure: number): JsonObject {
  return {
    id: `look-478-${tone_map}-${exposure}`, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #478 acceptance look.',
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

export const AGENT = 'agent:sess-alpha';
export function sessionDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #478 acceptance fixture.`, size, camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export const camera = (position: V3, target: V3, fov: number, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 400, ...extra } });
export const matte = (rho: number): JsonObject => ({ kind: 'material@1', params: { base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0 } });
export const sun = (illuminance: number, rot: V3, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], ...params }, at: { rot } });
export const spot = (power: number, pos: V3, rot: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.spot@1', params: { power, color: [1, 1, 1], ...params }, at: { pos, rot } });
export const puff = (pos: V3, radius: number, seed: number, parent: string): JsonObject => ({ kind: 'puff@1', params: { radius, density: 0.9, seed }, at: { pos }, parent });
export const group = (): JsonObject => ({ kind: 'group@1', params: {} });
export const volume = (params: JsonObject, pos?: V3): JsonObject => ({ kind: 'volume@1', params, ...(pos ? { at: { pos } } : {}) });
export const plainSky = (params: JsonObject = {}): JsonObject =>
  ({ kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], ...params } });
export const physicalSky = (params: JsonObject = {}): JsonObject => ({ kind: 'sky@1', params: { atmosphere: 'physical', sun: 'sun', ...params } });
export const FROXELS: JsonObject = { cells: [160, 90], slices: 64, range: 100 };
export const toward = (elevation: number): V3 => [-elevation, 0, 0];
export const linearChannel = (path: string, a: number, b: number, span: number): JsonObject =>
  ({ target: path, type: 'f32', keys: { k0: { t: '0s', value: a, interp: 'linear' }, k1: { t: `${span}s`, value: b, interp: 'linear' } } });
export const withoutItems = (doc: JsonObject, ids: string[]): JsonObject => {
  const d = JSON.parse(JSON.stringify(doc)) as JsonObject;
  const items = d['items'] as JsonObject;
  for (const id of ids) delete items[id];
  return d;
};
export const withSkyParams = (doc: JsonObject, sky: string, change: (p: JsonObject) => void): JsonObject => {
  const d = JSON.parse(JSON.stringify(doc)) as JsonObject;
  change(((d['items'] as JsonObject)[sky] as JsonObject)['params'] as JsonObject);
  return d;
};

export interface View3d {
  doc: string; look?: JsonObject; size: [number, number]; from?: number; frames?: number; fps?: number;
  capture?: 'every' | number[]; targets?: string[]; seeks?: { after: number; to: number }[];
  volumes?: boolean; fog_points?: [number, number][]; rung?: 'effects_off';
}
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', look: PLAIN_LOOK, frames: 1, capture: [0], ...(v as unknown as JsonObject) });

export interface ViewFrame { frame: number; raw: JsonObject; final: string | null; shafts: string | null; pixel_hash: string | null }
const optStr = (v: JsonValue | undefined, what: string): string | null => (v === undefined || v === null ? null : str(v, what));
export function framesOf(reply: JsonObject, what: string): ViewFrame[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((v, i): ViewFrame => {
    const f = obj(v, `${what}: frames[${i}]`); const at = `${what}: frames[${i}]`;
    return { frame: num(f['frame'], `${at}.frame`), raw: f, final: optStr(f['final'], `${at}.final`), shafts: optStr(f['shafts'], `${at}.shafts`), pixel_hash: optStr(f['pixel_hash'], `${at}.pixel_hash`) };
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

export interface FogPoint { at: [number, number]; transmittance: V3; in_scatter: V3 }
export function fogPointsOf(f: ViewFrame, what: string): FogPoint[] {
  return arr(f.raw['fog_points'], `${what}: frame ${f.frame} reports its fog points`).map((v, i) => {
    const r = obj(v, `${what}: fog_points[${i}]`);
    const at = arr(r['at'], `${what}: fog_points[${i}].at`).map((x) => num(x, 'a fog point\'s at')) as [number, number];
    return { at, transmittance: rgb(r['transmittance'], `${what}: fog_points[${i}].transmittance`), in_scatter: rgb(r['in_scatter'], `${what}: fog_points[${i}].in_scatter`) };
  });
}
export interface VolumesKey { on: boolean; fog: string; march: boolean; items: Record<string, string> }
export function volumesOf(f: ViewFrame, what: string): VolumesKey {
  const v = obj(f.raw['volumes'], `${what}: frame ${f.frame} reports its volumes`);
  const items = obj(v['items'], `${what}: frame ${f.frame}'s volumes.items`);
  return {
    on: bool(v['on'], `${what}: volumes.on`), fog: str(v['fog'], `${what}: volumes.fog`), march: bool(v['march'], `${what}: volumes.march`),
    items: Object.fromEntries(Object.entries(items).map(([k, x]) => [k, str(x, `${what}: volumes.items.${k}`)])),
  };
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
export function decodePngRgb(file: Buffer): { width: number; height: number; rgb: Uint8Array } {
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
export function finalCodes(out: string, f: ViewFrame, size: [number, number], what: string): (x: number, y: number, c: number) => number {
  const png = decodePngRgb(readNamed(out, f.final, 'png', `${what}: frame ${f.frame}'s final`));
  expect([png.width, png.height], `${what}: frame ${f.frame}'s final is the view's size`).toEqual(size);
  return (x, y, c) => png.rgb[(y * size[0] + x) * 3 + c]!;
}

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const rad = (d: number): number => (d * Math.PI) / 180;
export const luminance = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export interface Pinhole { position: V3; target: V3; fov: number; size: [number, number] }
export function rayAt(cam: Pinhole, sx: number, sy: number): V3 {
  const f = unit(sub(cam.target, cam.position)); const r = unit(cross(f, [0, 1, 0])); const u = cross(r, f);
  const focal = Math.max(...cam.size) / 2 / Math.tan(rad(cam.fov) / 2);
  return unit(add(add(f, scale(r, (sx - cam.size[0] / 2) / focal)), scale(u, -(sy - cam.size[1] / 2) / focal)));
}
export function slab(o: V3, d: V3, lo: V3, hi: V3): [number, number] | null {
  let t0 = -Infinity; let t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]!) < 1e-12) { if (o[k]! < lo[k]! || o[k]! > hi[k]!) return null; continue; }
    let a = (lo[k]! - o[k]!) / d[k]!; let b = (hi[k]! - o[k]!) / d[k]!;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
  }
  return t0 <= t1 ? [t0, t1] : null;
}
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const FOG_BOX = {
  size: [321, 181] as [number, number], centre: [0, 2, 10] as V3, side: 4, density: 0.2, sunLx: 100, elevation: 45,
  cam: { position: [0, 2, 0] as V3, target: [0, 2, 10] as V3, fov: 50, size: [321, 181] as [number, number] } as Pinhole,
  rays: [-36, -18, 0, 18, 36].flatMap((dx) => [-20, 20].map((dy) => [160 + dx, 90 + dy] as [number, number])),
  centrePixel: [160, 90] as [number, number], missPixel: [300, 90] as [number, number],
};
export function fogBoxDoc(opts: { id?: string; noise?: JsonObject; channels?: JsonObject[] } = {}): JsonObject {
  const side = FOG_BOX.side;
  return sessionDoc(opts.id ?? 'fog-box', FOG_BOX.size, {
    cam: camera(FOG_BOX.cam.position, FOG_BOX.cam.target, FOG_BOX.cam.fov),
    sky: plainSky({ froxels: FROXELS }),
    mist_box: volume({ kind: 'fog', shape: 'box', size: [side, side, side], density: FOG_BOX.density, albedo: [1, 1, 1], edge: 0, ...(opts.noise ? { noise: opts.noise } : {}) }, FOG_BOX.centre),
    sun: sun(FOG_BOX.sunLx, toward(FOG_BOX.elevation), { shadow: true }),
  }, opts.channels ? { channels: Object.fromEntries(opts.channels.map((c, i) => [`ch${i}`, c])) } : {});
}
export function fogBoxReference(d: V3): { transmittance: number; inScatter: number } {
  const h = FOG_BOX.side / 2; const c = FOG_BOX.centre;
  const lo: V3 = [c[0] - h, c[1] - h, c[2] - h]; const hi: V3 = [c[0] + h, c[1] + h, c[2] + h];
  const span = slab(FOG_BOX.cam.position, d, lo, hi);
  if (!span) return { transmittance: 1, inScatter: 0 };
  const [t0, t1] = [Math.max(0, span[0]), span[1]];
  const e = rad(FOG_BOX.elevation); const l: V3 = [0, Math.sin(e), Math.cos(e)];
  const sigma = FOG_BOX.density; const phase = 1 / (4 * Math.PI); const n = 20_000; const ds = (t1 - t0) / n;
  let inScatter = 0;
  for (let i = 0; i < n; i++) {
    const s = t0 + (i + 0.5) * ds;
    const p = add(FOG_BOX.cam.position, scale(d, s));
    const toSun = slab(p, l, lo, hi)![1];
    inScatter += sigma * phase * FOG_BOX.sunLx * Math.exp(-sigma * (s - t0)) * Math.exp(-sigma * toSun) * ds;
  }
  return { transmittance: Math.exp(-sigma * (t1 - t0)), inScatter };
}

export const HALL = {
  size: [320, 200] as [number, number], lo: [-5, 0, -6] as V3, hi: [5, 4, 6] as V3,
  window: { x: [-1.5, 1.5] as [number, number], y: [1.5, 3.2] as [number, number] },
  cam: { position: [4.5, 1.8, -5.5] as V3, target: [0, 1.5, 3] as V3, fov: 70, size: [320, 200] as [number, number] } as Pinhole,
  spot: { pos: [-4.5, 2, 0] as V3, dir: [1, 0, 0] as V3, rot: [0, -90, 0] as V3, inner: 15, outer: 25, range: 12 },
  partition: { lo: [-2.05, 0, -3] as V3, hi: [-1.95, 2, 3] as V3 },
  fog: 0.05,
};
export function hallDoc(opts: { id?: string; froxels?: boolean; partition?: boolean; wall?: number; power?: number; channels?: JsonObject[] } = {}): JsonObject {
  const wall = { material: 'wall' }; const w = HALL.window; const s = HALL.spot;
  const items: Record<string, JsonObject> = {
    cam: camera(HALL.cam.position, HALL.cam.target, HALL.cam.fov),
    sky: plainSky({
      fog: [1, 1, 1], fog_density: HALL.fog, fog_curve: 'exp', shafts: { lights: ['spot'], steps: 24, resolution: 'full', phase: 0 },
      ...(opts.froxels === false ? {} : { froxels: FROXELS }),
    }),
    wall: matte(opts.wall ?? 0.6),
    floor: box([10.4, 0.2, 12.4], [0, -0.1, 0], wall), ceiling: box([10.4, 0.2, 12.4], [0, 4.1, 0], wall),
    wall_w: box([0.2, 4.2, 12.4], [-5.1, 2, 0], wall), wall_e: box([0.2, 4.2, 12.4], [5.1, 2, 0], wall), wall_n: box([10.4, 4.2, 0.2], [0, 2, -6.1], wall),
    south_l: box([3.7, 4.2, 0.2], [-3.35, 2, 6.1], wall), south_r: box([3.7, 4.2, 0.2], [3.35, 2, 6.1], wall),
    south_low: box([3, w.y[0], 0.2], [0, w.y[0] / 2, 6.1], wall), south_high: box([3, 4.2 - w.y[1], 0.2], [0, (4.2 + w.y[1]) / 2, 6.1], wall),
    spot: spot(opts.power ?? 6_000, s.pos, s.rot, { shadow: true, inner: s.inner, outer: s.outer, range: s.range }),
  };
  if (opts.partition !== false) items['partition'] = box([0.1, 2, 6], [-2, 1, 0], wall);
  return sessionDoc(opts.id ?? 'hall-spot', HALL.size, items, opts.channels ? { channels: Object.fromEntries(opts.channels.map((c, i) => [`ch${i}`, c])) } : {});
}
export function hallHit(o: V3, d: V3, partition: boolean): number {
  let t = slab(o, d, HALL.lo, HALL.hi)![1];
  const p = partition ? slab(o, d, HALL.partition.lo, HALL.partition.hi) : null;
  if (p && p[0] > 0 && p[0] < t) t = p[0];
  return t;
}
export function inCone(p: V3, grow: number, angle: number): boolean {
  const s = HALL.spot; const v = sub(p, s.pos); const a = dot(v, s.dir);
  if (a <= 0) return false;
  const r = Math.hypot(...sub(v, scale(s.dir, a)));
  return r <= a * Math.tan(rad(angle)) + grow && Math.hypot(...v) <= s.range + grow;
}
export function inWallShadow(p: V3, grow: number): boolean {
  const s = HALL.spot.pos;
  if (p[0] <= HALL.partition.hi[0] - grow) return false;
  const k = (-2 - s[0]) / (p[0] - s[0]);
  const y = s[1] + k * (p[1] - s[1]); const z = s[2] + k * (p[2] - s[2]);
  return y < 2 + grow * k && y > -grow * k && Math.abs(z) < 3 + grow * k;
}
export const inHall = (p: V3, grow: number): boolean => p.every((c, k) => c > HALL.lo[k]! - grow && c < HALL.hi[k]! + grow);

export const CLOUD = {
  bottom: 1_500, top: 1_800, density: 0.005,
  up: { size: [161, 161] as [number, number], cam: { position: [0, 1, 0] as V3, target: [0, 100, 1] as V3, fov: 40, size: [161, 161] as [number, number] } as Pinhole },
  sunset: { size: [161, 161] as [number, number], elevation: 4, above: [0, 2_400, 0] as V3, below: [0, 900, 0] as V3 },
};
export const cloudLayer = (params: JsonObject = {}): JsonObject =>
  volume({ kind: 'cloud', bottom: CLOUD.bottom, top: CLOUD.top, coverage: 1, density: CLOUD.density, noise: null, ...params });
export function cloudUpDoc(): JsonObject {
  const c = CLOUD.up.cam;
  return sessionDoc('cloud-overhead', CLOUD.up.size, {
    cam: camera(c.position, c.target, c.fov, { far: 5_000 }), sky: plainSky(), layer: cloudLayer(), sun: sun(100_000, toward(90), { shadow: true }),
  });
}
export function cloudSunsetDoc(from: 'above' | 'below'): JsonObject {
  const s = CLOUD.sunset; const position = s[from]; const target: V3 = [2_000, from === 'above' ? CLOUD.top : CLOUD.bottom, 0];
  return sessionDoc(`cloud-sunset-${from}`, s.size, {
    cam: camera(position, target, 40, { far: 20_000 }), sky: physicalSky(), layer: cloudLayer(), sun: sun(100_000, toward(s.elevation), { shadow: true }),
  });
}

export const FLOOR = {
  size: [101, 401] as [number, number], height: 1.5, pitch: 26, fog: 0.03, ambient: 0.5, column: 50, near: 2, far: 50,
};
export const floorCam = (): Pinhole => {
  const f = FLOOR; const p: V3 = [0, f.height, 0];
  return { position: p, target: [0, f.height - Math.tan(rad(f.pitch)) * 10, 10], fov: 60, size: f.size };
};
export function floorDoc(): JsonObject {
  const c = floorCam(); const a = FLOOR.ambient;
  return sessionDoc('receding-floor', FLOOR.size, {
    cam: camera(c.position, c.target, c.fov),
    sky: plainSky({ ambient_top: [a, a, a], ambient_low: [a, a, a], fog: [1, 1, 1], fog_density: FLOOR.fog, fog_curve: 'exp', froxels: FROXELS }),
    black: matte(0), floor: box([400, 0.2, 400], [0, -0.1, 0], { material: 'black' }),
  });
}
export function floorRows(): { y: number; distance: number }[] {
  const c = floorCam(); const rows: { y: number; distance: number }[] = [];
  for (let y = 0; y < FLOOR.size[1]; y++) {
    const d = rayAt(c, FLOOR.column + 0.5, y + 0.5);
    if (d[1] >= 0) continue;
    const distance = c.position[1] / -d[1];
    if (distance >= FLOOR.near && distance <= FLOOR.far) rows.push({ y, distance });
  }
  return rows;
}

export function mistDoc(opts: { volumes?: boolean; froxels?: boolean } = {}): JsonObject {
  const stone = { material: 'stone' };
  const items: Record<string, JsonObject> = {
    cam: camera([0, 1.7, -12], [0, 1.2, 20], 55),
    sky: plainSky({
      top: [0.35, 0.45, 0.6, 1], low: [0.6, 0.62, 0.65, 1], ambient_top: [0.4, 0.45, 0.55], ambient_low: [0.2, 0.2, 0.2],
      fog: [0.6, 0.62, 0.66], fog_density: 0.02, fog_curve: 'exp', fog_height: { top: 3, density: 0.1 }, ...(opts.froxels === false ? {} : { froxels: FROXELS }),
    }),
    stone: matte(0.5), ground: box([200, 0.2, 200], [0, -0.1, 0], stone),
    near_block: box([2, 3, 2], [-3, 1.5, 4], stone), far_block: box([4, 8, 4], [5, 4, 40], stone),
    sun: sun(50_000, [-30, 40, 0], { shadow: true }),
  };
  if (opts.volumes !== false) {
    items['mist_box'] = volume({ kind: 'fog', shape: 'box', size: [6, 3, 6], density: 0.3, edge: 0.5 }, [2, 1.5, 12]);
    items['layer'] = cloudLayer({ coverage: 0.6, noise: { scale: 2_000, seed: 3, drift: 5 } });
  }
  return sessionDoc('mist', [320, 200], items);
}
export const BANK = { puffs: [[-40, 60, 300], [0, 70, 320], [40, 55, 310], [-15, 80, 340], [25, 85, 330]] as V3[] };
export function bankDoc(opts: { layer?: boolean; bank?: boolean } = {}): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: camera([0, 2, 0], [0, 60, 300], 60, { far: 5_000 }),
    sky: plainSky({ top: [0.3, 0.45, 0.7, 1], low: [0.55, 0.6, 0.7, 1], ambient_top: [0.4, 0.45, 0.55], ambient_low: [0.2, 0.2, 0.2] }),
    sun: sun(60_000, [-35, 20, 0], { shadow: true }),
  };
  if (opts.bank !== false) {
    items['bank'] = group();
    BANK.puffs.forEach((p, i) => { items[`puff_${i}`] = puff(p, 25, i + 1, 'bank'); });
  }
  if (opts.layer !== false) items['layer'] = cloudLayer({ coverage: 0.7, noise: { scale: 2_000, seed: 5, drift: 5 }, fallback: 'bank' });
  return sessionDoc('cloud-bank', [320, 200], items);
}
