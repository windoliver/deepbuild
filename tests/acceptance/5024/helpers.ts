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
const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #5024.d070d5d9',
  2: 'AC2 #5024.09c0645e',
} as const;

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonValue[];
}
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;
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
const RUN_BIN_PREFIX = 'deep-5024-bin-run-';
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5024-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted = 'data_fallback_draws_nothing' | 'data_key_leaves_out_slices';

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
export function only(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const frames = arr(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame`).toBe(1);
  return obj(frames[0], `${what}: frames[0]`);
}

const ROLES = { cold: '#1f4fd6', warm: '#f2c40c' } as const;
const PLAIN_LOOK: JsonObject = {
  id: 'look-5024-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #5024 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', blue: ROLES.cold, yellow: ROLES.warm },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', cold: 'blue', warm: 'yellow' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const SIZE: [number, number] = [65, 65];
export const CENTRE: [number, number] = [32, 32];
const SIDE = 0.64;
const BACKDROP = 0.2;

function sessionDoc(id: string, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #5024 acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}

export interface Grid { sha: string; path: string }
export function writeRisingGrid(dir: string): Grid {
  const dims: V3 = [65, 16, 16];
  const bytes = Buffer.alloc(dims[0] * dims[1] * dims[2] * 4);
  for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) bytes.writeFloatLE(x / 64, (x + dims[0] * (y + dims[1] * z)) * 4);
  const sha = sha256(bytes);
  const path = join(dir, `${sha}.grid`);
  writeFileSync(path, bytes);
  return { sha, path };
}
export function sliceDoc(grid: Grid | null): JsonObject {
  const scan: JsonObject | null = grid === null ? null : {
    kind: 'volume@1', at: { pos: [0, 0, 0] },
    params: {
      kind: 'data', grid: grid.sha, dims: [65, 16, 16], dtype: 'f32', size: [SIDE, SIDE, SIDE], window: [0, 1],
      ramp: [{ at: 0, role: 'cold', opacity: 0 }, { at: 1, role: 'warm', opacity: 0 }], slice_planes: [{ normal: [0, 0, 1], offset: 0 }],
    },
  };
  return sessionDoc(grid === null ? 'backdrop-alone' : 'rising-slice', {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, -2], target: [0, 0, 0], fov: 30, near: 0.05, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [BACKDROP, BACKDROP, BACKDROP, 1], low: [BACKDROP, BACKDROP, BACKDROP, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    ...(scan === null ? {} : { scan }),
  });
}

interface View3d { doc: string; grid: Grid | null; rung?: 'effects_off'; volumes?: boolean }
export const view3dCall = (v: View3d): JsonObject => ({
  call: 'view3d', look: PLAIN_LOOK, frames: 1, capture: [0], size: SIZE, targets: ['final'], doc: v.doc,
  assets: v.grid === null ? {} : { [v.grid.sha]: v.grid.path },
  ...(v.rung ? { rung: v.rung } : {}), ...(v.volumes ? { volumes: true } : {}),
});

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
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
type Final = (x: number, y: number) => V3;
export function finalOf(out: string, frame: JsonObject, what: string): Final {
  const png = decodePngRgb(readNamed(out, frame['final'], 'png', `${what}: the final`));
  expect([png.width, png.height], `${what}: the final is the view's size`).toEqual(SIZE);
  return (x, y) => { const i = (y * SIZE[0] + x) * 3; return [png.rgb[i]!, png.rgb[i + 1]!, png.rgb[i + 2]!]; };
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
export function oklabMidpointCode(): V3 {
  const a = toOklab(hexRgb(ROLES.cold).map(decode) as V3); const b = toOklab(hexRgb(ROLES.warm).map(decode) as V3);
  return fromOklab([0, 1, 2].map((k) => (a[k]! + b[k]!) / 2) as V3).map(toCode) as V3;
}
export const backdropCode = (): V3 => [toCode(BACKDROP), toCode(BACKDROP), toCode(BACKDROP)];
export const offBy = (got: V3, want: V3): number => Math.max(...got.map((g, k) => Math.abs(g - want[k]!)));

const SLICE_HALF_PX = (SIDE / 2) / (2 * Math.tan((15 * Math.PI) / 180)) * (SIZE[0] / 2);
const BESIDE_MARGIN_PX = 2;
export function besideTheSlice(): [number, number][] {
  const at: [number, number][] = [];
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
    if (Math.max(Math.abs(x - CENTRE[0]), Math.abs(y - CENTRE[1])) >= SLICE_HALF_PX + BESIDE_MARGIN_PX) at.push([x, y]);
  }
  return at;
}

interface VolumesKey { on: boolean; items: JsonObject }
export function volumesOf(frame: JsonObject, what: string): VolumesKey {
  const v = obj(frame['volumes'], `${what}: the frame reports its volumes`);
  expect(typeof v['on'], `${what}: volumes.on is a boolean, got ${shown(v['on'])}`).toBe('boolean');
  return { on: v['on'] as boolean, items: obj(v['items'], `${what}: volumes.items`) };
}
