import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, inflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #479.fbfeaf33',
  2: 'AC2 #479.dd848f9f',
  3: 'AC3 #479.62425007',
  4: 'AC4 #479.12633b46',
  5: 'AC5 #479.0c03f681',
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
export const nums = (value: JsonValue | undefined, n: number, what: string): number[] => {
  const a = arr(value, what).map((v, i) => num(v, `${what}[${i}]`));
  expect(a.length, `${what} holds ${n} numbers`).toBe(n);
  return a;
};
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';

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
const RUN_BIN_PREFIX = 'deep-479-bin-run-';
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-479-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted = 'data_march_uncorrected_opacity' | 'data_ramp_in_srgb' | 'data_window_unmeasured' | 'data_max_mean_along_ray' | 'data_max_first_above_threshold';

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

export const ROLES = { cold: '#1f4fd6', warm: '#f2c40c' } as const;
export function look(tone_map: 'none' | 'filmic', exposure: number): JsonObject {
  return {
    id: `look-479-${tone_map}-${exposure}`, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #479 acceptance look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', blue: ROLES.cold, yellow: ROLES.warm },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', cold: 'blue', warm: 'yellow' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map, exposure, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  };
}
export const PLAIN_LOOK = look('none', -Math.log2(1.2));

export function sessionDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #479 acceptance fixture.`, size, camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const camera = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far: 100 } });
export const backdrop = (level: number): JsonObject =>
  ({ kind: 'sky@1', params: { top: [level, level, level, 1], low: [level, level, level, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } });
export const SIDE = 0.64;
export interface Grid { sha: string; path: string; dims: V3; dtype: 'u8' | 'u16' | 'f32' }
export const dataVolume = (grid: Grid, params: JsonObject): JsonObject =>
  ({ kind: 'volume@1', params: { kind: 'data', grid: grid.sha, dims: grid.dims, dtype: grid.dtype, size: [SIDE, SIDE, SIDE], ...params }, at: { pos: [0, 0, 0] } });
export const ramp = (cold: number, warm: number): JsonObject[] => [{ at: 0, role: 'cold', opacity: cold }, { at: 1, role: 'warm', opacity: warm }];

export function writeGrid(dir: string, dims: V3, dtype: 'u8' | 'f32', value: (x: number, y: number, z: number) => number): Grid {
  const n = dims[0] * dims[1] * dims[2];
  const bytes = Buffer.alloc(n * (dtype === 'u8' ? 1 : 4));
  for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) {
    const i = x + dims[0] * (y + dims[1] * z);
    if (dtype === 'u8') bytes.writeUInt8(value(x, y, z), i); else bytes.writeFloatLE(value(x, y, z), i * 4);
  }
  const sha = sha256(bytes);
  const path = join(dir, `${sha}.grid`);
  writeFileSync(path, bytes);
  return { sha, path, dims, dtype };
}
export const TWO_CUBE_SIZE: [number, number] = [201, 201];
export function twoCubes(out: string, front: number, back: number): Grid {
  const inCube = (x: number, y: number) => x >= 28 && x <= 35 && y >= 28 && y <= 35;
  return writeGrid(out, [64, 64, 64], 'u8', (x, y, z) => (!inCube(x, y) ? 0 : z >= 12 && z <= 19 ? front : z >= 44 && z <= 51 ? back : 0));
}
export function twoCubeDoc(grid: Grid, steps: number, cam: JsonObject): JsonObject {
  return sessionDoc(`two-cubes-${steps}`, TWO_CUBE_SIZE, { cam, sky: backdrop(0), scan: dataVolume(grid, { window: [0, 255], ramp: ramp(1, 1), steps, mode: 'max' }) });
}
export const assetsOf = (...grids: Grid[]): JsonObject => Object.fromEntries(grids.map((g) => [g.sha, g.path]));

export interface View3d { doc: string; look?: JsonObject; size: [number, number]; assets: JsonObject; from?: number; frames?: number; fps?: number; capture?: number[]; targets?: string[] }
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', look: PLAIN_LOOK, frames: 1, capture: [0], ...(v as unknown as JsonObject) });

export interface ViewFrame { frame: number; raw: JsonObject }
export function framesOf(reply: JsonObject, what: string): ViewFrame[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((v, i) => { const f = obj(v, `${what}: frames[${i}]`); return { frame: num(f['frame'], `${what}: frames[${i}].frame`), raw: f }; });
}
export const only = (reply: JsonObject, what: string): ViewFrame => { const f = framesOf(reply, what); expect(f.length, `${what}: one frame`).toBe(1); return f[0]!; };
export function frameAt(frames: ViewFrame[], n: number, what: string): ViewFrame {
  const f = frames.find((x) => x.frame === n);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export const hashOf = (f: ViewFrame, what: string): string => str(f.raw['pixel_hash'], `${what}: frame ${f.frame}'s pixel_hash`);

export function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export function linearAt(out: string, f: ViewFrame, size: [number, number], x: number, y: number, what: string): V3 {
  const file = readNamed(out, f.raw['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  const at = (y * size[0] + x) * 16;
  return [file.readFloatLE(at), file.readFloatLE(at + 4), file.readFloatLE(at + 8)];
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
export function finalCodeAt(out: string, f: ViewFrame, size: [number, number], x: number, y: number, what: string): V3 {
  const png = decodePngRgb(readNamed(out, f.raw['final'], 'png', `${what}: the final`));
  expect([png.width, png.height], `${what}: the final is the view's size`).toEqual(size);
  const i = (y * size[0] + x) * 3;
  return [png.rgb[i]!, png.rgb[i + 1]!, png.rgb[i + 2]!];
}

const decode = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encode = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const hexRgb = (hex: string): V3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as V3;
function toOklab([r, g, b]: V3): V3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab([L, a, b]: V3): V3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const toCode = (linear: number): number => Math.round(Math.min(1, Math.max(0, encode(linear))) * 255);
export function oklabRampCode(at: number): V3 {
  const a = toOklab(hexRgb(ROLES.cold).map(decode) as V3); const b = toOklab(hexRgb(ROLES.warm).map(decode) as V3);
  return fromOklab([0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * at) as V3).map(toCode) as V3;
}
export function srgbRampCode(at: number): V3 {
  const a = hexRgb(ROLES.cold); const b = hexRgb(ROLES.warm);
  return [0, 1, 2].map((k) => Math.round((a[k]! + (b[k]! - a[k]!) * at) * 255)) as V3;
}
export const offBy = (got: V3, want: V3): number => Math.max(...got.map((g, k) => Math.abs(g - want[k]!)));

export const TOOL_PLANT_ENV = 'DEEP_479_PLANT';
export type ToolPlanted = 'nrrd_ignores_byte_order' | 'vdb_ignores_transform';
export interface ToolAnswer { outputs?: Record<string, Buffer>; refused?: string }
export function runImportTool(entry: string, params: JsonObject, file: Buffer, planted?: ToolPlanted): ToolAnswer {
  const path = join(REPO, 'packages', 'jobs', 'import', entry);
  expect(existsSync(path), `the import tool's entry ${join('packages', 'jobs', 'import', entry)} exists`).toBe(true);
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: tmpdir(), ...(planted ? { [TOOL_PLANT_ENV]: planted } : {}) };
  const run = spawnSync(process.execPath, [path], { cwd: dirname(path), env, input: `${JSON.stringify({ params, inputs: { file: file.toString('base64') } })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const name = `node ${entry}${planted ? ` with ${TOOL_PLANT_ENV}=${planted}` : ''}`;
  expect(run.error, `${name} ran`).toBeUndefined();
  expect(run.status, `${name} exited 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  if (typeof answer['refused'] === 'string') return { refused: answer['refused'] };
  const outputs = obj(answer['outputs'], `${name}: outputs`);
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, Buffer.from(str(v, `${name}: outputs.${k}`), 'base64')])) };
}
export function reportOf(answer: ToolAnswer, what: string): JsonObject {
  expect(answer.refused, `${what} imports, not refused`).toBeUndefined();
  const report = answer.outputs?.['report'];
  expect(report, `${what} writes a report`).toBeDefined();
  return obj(JSON.parse(report!.toString('utf8')) as JsonValue, `${what}: the report`);
}

export function nrrd(fields: Record<string, string>, data: Buffer): Buffer {
  const header = ['NRRD0004', ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`), '', ''].join('\n');
  return Buffer.concat([Buffer.from(header, 'latin1'), gzipSync(data)]);
}

class Bytes {
  parts: Buffer[] = [];
  get length(): number { return this.parts.reduce((s, p) => s + p.length, 0); }
  put(b: Buffer): this { this.parts.push(b); return this; }
  u8(v: number): this { const b = Buffer.alloc(1); b.writeUInt8(v); return this.put(b); }
  i32(v: number): this { const b = Buffer.alloc(4); b.writeInt32LE(v); return this.put(b); }
  u32(v: number): this { const b = Buffer.alloc(4); b.writeUInt32LE(v); return this.put(b); }
  i64(v: number): this { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); return this.put(b); }
  f64s(v: number[]): this { const b = Buffer.alloc(8 * v.length); v.forEach((x, i) => b.writeDoubleLE(x, i * 8)); return this.put(b); }
  f32s(v: Float32Array): this { return this.put(Buffer.from(v.buffer, v.byteOffset, v.byteLength)); }
  text(s: string): this { const b = Buffer.from(s, 'utf8'); return this.u32(b.length).put(b); }
  bytes(): Buffer { return Buffer.concat(this.parts); }
}
const mask = (bits: number, on: Iterable<number>): Buffer => {
  const b = Buffer.alloc(bits / 8);
  for (const n of on) b[n >> 3]! |= 1 << (n & 7);
  return b;
};
const NO_MASK_AND_ALL_VALS = 6;
const lex = (a: V3, b: V3): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const floorTo = (v: number, d: number): number => Math.floor(v / d) * d;

export interface VdbSphere { name: string; radius: number; voxel: number; translation: V3 }
export function vdbSphere(s: VdbSphere): Buffer {
  const reach = s.radius + 1;
  const leaves = new Map<string, { origin: V3; values: Float32Array; on: Set<number> }>();
  for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++) for (let z = -reach; z <= reach; z++) {
    const v = Math.min(1, Math.max(0, (s.radius - Math.hypot(x, y, z)) / 2 + 0.5));
    if (v <= 0) continue;
    const origin: V3 = [floorTo(x, 8), floorTo(y, 8), floorTo(z, 8)];
    const key = origin.join(',');
    if (!leaves.has(key)) leaves.set(key, { origin, values: new Float32Array(512), on: new Set() });
    const leaf = leaves.get(key)!; const n = ((x & 7) << 6) + ((y & 7) << 3) + (z & 7);
    leaf.values[n] = v; leaf.on.add(n);
  }
  type Leaf = { origin: V3; values: Float32Array; on: Set<number> };
  const groupBy = <T extends { origin: V3 }>(items: T[], dim: number) => {
    const out = new Map<string, { origin: V3; children: T[] }>();
    for (const it of items) {
      const origin: V3 = [floorTo(it.origin[0], dim), floorTo(it.origin[1], dim), floorTo(it.origin[2], dim)];
      const k = origin.join(',');
      if (!out.has(k)) out.set(k, { origin, children: [] });
      out.get(k)!.children.push(it);
    }
    return [...out.values()].sort((a, b) => lex(a.origin, b.origin));
  };
  const offset = (o: V3, dim: number, child: number, log2: number): number =>
    (((o[0] & (dim - 1)) / child) << (2 * log2)) + (((o[1] & (dim - 1)) / child) << log2) + ((o[2] & (dim - 1)) / child);
  const lower = groupBy([...leaves.values()], 128).map((n) => ({ ...n, children: n.children.sort((a, b) => offset(a.origin, 128, 8, 4) - offset(b.origin, 128, 8, 4)) }));
  const upper = groupBy(lower, 4096).map((n) => ({ ...n, children: n.children.sort((a, b) => offset(a.origin, 4096, 128, 5) - offset(b.origin, 4096, 128, 5)) }));
  const topology = new Bytes().i32(1).put(Buffer.from(new Float32Array([0]).buffer)).u32(0).u32(upper.length);
  const buffers = new Bytes();
  for (const u of upper) {
    topology.i32(u.origin[0]).i32(u.origin[1]).i32(u.origin[2]);
    topology.put(mask(32768, u.children.map((c) => offset(c.origin, 4096, 128, 5)))).put(mask(32768, [])).u8(NO_MASK_AND_ALL_VALS).f32s(new Float32Array(32768));
    for (const l of u.children) {
      topology.put(mask(4096, l.children.map((c) => offset(c.origin, 128, 8, 4)))).put(mask(4096, [])).u8(NO_MASK_AND_ALL_VALS).f32s(new Float32Array(4096));
      for (const leaf of l.children as Leaf[]) {
        topology.put(mask(512, leaf.on));
        buffers.put(mask(512, leaf.on)).u8(NO_MASK_AND_ALL_VALS).f32s(leaf.values);
      }
    }
  }
  const head = new Bytes().i64(0x56444220).u32(224).u32(10).u32(0).u8(1).put(Buffer.from('4f1c2a7e-0b3d-4c59-9e21-7a6d5b4c3e2f', 'latin1')).u32(0).i32(1);
  const descriptor = new Bytes().text(s.name).text('Tree_float_5_4_3').text('');
  const gridPos = head.length + descriptor.length + 24;
  const grid = new Bytes().u32(0).u32(2).text('class').text('string').text('fog volume').text('name').text('string').text(s.name)
    .text('UniformScaleTranslateMap').f64s(s.translation).f64s([s.voxel, s.voxel, s.voxel]).put(topology.bytes());
  const blockPos = gridPos + grid.length;
  const endPos = blockPos + buffers.length;
  return Buffer.concat([head.bytes(), descriptor.i64(gridPos).i64(blockPos).i64(endPos).bytes(), grid.bytes(), buffers.bytes()]);
}
