import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #447.b370b29c',
  2: 'AC2 #447.d46c7704',
  3: 'AC3 #447.5c3b7657',
  4: 'AC4 #447.9bd91c33',
  5: 'AC5 #447.0c1b1036',
  6: 'AC6 #447.f0818a7e',
  7: 'AC7 #447.1edbae1b',
  8: 'AC8 #447.56c9fd4e',
  9: 'AC9 #447.4662e7a5',
  10: 'AC10 #447.a6529927',
  11: 'AC11 #447.376d1342',
  12: 'AC12 #447.56857fb8',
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
    if (!(relOff(g, want[c]!) <= tol)) out.push(`${what}: the ${CHANNELS[c]} channel reads ${g.toFixed(5)}, not ${want[c]!.toFixed(5)} within ${(tol * 100).toFixed(1)}% (off ${(relOff(g, want[c]!) * 100).toFixed(2)}%)`);
  });
  return out;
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
const RUN_BIN_PREFIX = 'deep-447-bin-run-';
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-447-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted =
  | 'atmosphere_tables_every_frame' | 'probe_key_influence_only' | 'probe_key_omits_lights' | 'local_map_stale'
  | 'probe_parallax_none' | 'probe_grid_no_visibility' | 'probe_capture_ignores_far' | 'prefilter_fast_always'
  | 'cluster_arrival_order' | 'area_emission_center_texel' | 'shafts_ignore_shadow' | 'shafts_offset_from_frames_drawn'
  | 'bake_key_omits_content' | 'ozone_half_width';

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
export function holdsNumber(v: JsonValue | undefined, n: number): boolean {
  if (typeof v === 'number') return v === n;
  if (typeof v === 'string') return new RegExp(`(^|[^0-9.])${n}([^0-9.]|$)`).test(v);
  if (Array.isArray(v)) return v.some((x) => holdsNumber(x, n));
  if (isObject(v)) return Object.values(v).some((x) => holdsNumber(x, n));
  return false;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(tone_map: 'none' | 'filmic', exposure: number): JsonObject {
  return {
    id: `look-447-${tone_map}-${exposure}`, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #447 acceptance look.',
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
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #447 acceptance fixture.`, size, camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export const sphere = (radius: number, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.sphere@1', params: { radius }, at: { pos }, ...extra });
export const camera = (position: V3, target: V3, fov: number, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 400, ...extra } });
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rho: number, extra: JsonObject = {}): JsonObject => material({ base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0, ...extra });
export const mirrorish = (): JsonObject => material({ base_color: [0.95, 0.95, 0.95, 1], metallic: 1, roughness: 0.05 });
export const sun = (illuminance: number, rot: V3, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], ...params }, at: { rot } });
export const point = (power: number, pos: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.point@1', params: { power, color: [1, 1, 1], ...params }, at: { pos } });
export const spot = (power: number, pos: V3, rot: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.spot@1', params: { power, color: [1, 1, 1], ...params }, at: { pos, rot } });
export const area = (power: number, pos: V3, rot: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.area@1', params: { power, color: [1, 1, 1], shape: 'rect', ...params }, at: { pos, rot } });
export const reflectionProbe = (pos: V3, size: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.probe@1', params: { type: 'reflection', size, ...params }, at: { pos } });
export const irradianceProbe = (pos: V3, size: V3, irradiance: JsonObject, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.probe@1', params: { type: 'irradiance', size, irradiance, ...params }, at: { pos } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const physicalSky = (params: JsonObject = {}): JsonObject => ({ kind: 'sky@1', params: { atmosphere: 'physical', sun: 'sun', ...params } });
export const linearChannel = (path: string, a: number, b: number, span: number): JsonObject =>
  ({ target: path, type: 'f32', keys: { k0: { t: '0s', value: a, interp: 'linear' }, k1: { t: `${span}s`, value: b, interp: 'linear' } } });
export const set = (id: string, path: string, value: JsonValue): JsonObject => ({ op: 'set', id, path: `items/${id}/${path}`, value });
export const toward = (elevation: number): V3 => [-elevation, 0, 0];
export function withOps(doc: JsonObject, ops: JsonObject[]): JsonObject {
  const d = JSON.parse(JSON.stringify(doc)) as JsonObject;
  for (const op of ops) {
    const parts = String(op['path']).split('/');
    let at = d as { [k: string]: JsonValue };
    for (const p of parts.slice(0, -1)) at = at[p] as { [k: string]: JsonValue };
    at[parts[parts.length - 1]!] = op['value'] as JsonValue;
  }
  return d;
}

export interface Patch { frame: number; writer: string; ops: JsonObject[] }
export interface View3d {
  doc: string; look?: JsonObject; size: [number, number]; from?: number; frames?: number; fps?: number;
  capture?: 'every' | number[]; targets?: string[]; assets?: Record<string, string>; patches?: Patch[];
  seeks?: { after: number; to: number }[]; shadows?: boolean; clusters?: boolean;
  atmosphere?: boolean; probes?: boolean; environment?: boolean; probe_points?: [number, number][];
  bakes?: Record<string, { inputs: string; grid: string }>;
}
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', look: PLAIN_LOOK, frames: 1, capture: [0], ...(v as unknown as JsonObject) });
export const lightInputsCall = (doc: string, probe: string, extra: JsonObject = {}): JsonObject => ({ call: 'light_inputs', doc, probe, ...extra });

export interface Table { key: string; built: boolean }
export interface ProbeRow { id: string; type: string; key: string; captured: boolean; ready: boolean; stale: boolean; pixel_hash: string | null; grid: string | null }
export interface ProbePoint { at: [number, number]; position: V3; normal: V3; weights: Map<string, number>; environment: number; lookup: Map<string, V3>; irradiance: V3 | null }
export interface ViewFrame {
  frame: number; raw: JsonObject; final: string | null; linear: string | null; shafts: string | null; pixel_hash: string | null; settling: boolean;
}
const optStr = (v: JsonValue | undefined, what: string): string | null => (v === undefined || v === null ? null : str(v, what));
export function framesOf(reply: JsonObject, what: string): ViewFrame[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((v, i): ViewFrame => {
    const f = obj(v, `${what}: frames[${i}]`); const at = `${what}: frames[${i}]`;
    return {
      frame: num(f['frame'], `${at}.frame`), raw: f, final: optStr(f['final'], `${at}.final`), linear: optStr(f['linear'], `${at}.linear`),
      shafts: optStr(f['shafts'], `${at}.shafts`), pixel_hash: optStr(f['pixel_hash'], `${at}.pixel_hash`), settling: f['settling'] === true,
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
export function atmosphereOf(f: ViewFrame, what: string): { tables: Record<string, Table>; sun: { light: string; transmittance: V3; illuminance: V3 } } {
  const a = obj(f.raw['atmosphere'], `${what}: frame ${f.frame} reports its atmosphere`);
  const t = obj(a['tables'], `${what}: frame ${f.frame}'s atmosphere.tables`);
  const tables: Record<string, Table> = {};
  for (const name of ['transmittance', 'multiple_scattering', 'sky_view', 'aerial_perspective']) {
    const r = obj(t[name], `${what}: frame ${f.frame}'s atmosphere.tables.${name}`);
    tables[name] = { key: str(r['key'], `${name}.key`), built: bool(r['built'], `${name}.built`) };
  }
  const s = obj(a['sun'], `${what}: frame ${f.frame}'s atmosphere.sun`);
  return { tables, sun: { light: str(s['light'], 'atmosphere.sun.light'), transmittance: rgb(s['transmittance'], 'atmosphere.sun.transmittance'), illuminance: rgb(s['illuminance'], 'atmosphere.sun.illuminance') } };
}
export function probesOf(f: ViewFrame, what: string): ProbeRow[] {
  return arr(f.raw['probes'], `${what}: frame ${f.frame} reports its probes`).map((v, i) => {
    const r = obj(v, `${what}: frame ${f.frame}'s probes[${i}]`);
    return {
      id: str(r['id'], 'a probe row\'s id'), type: str(r['type'], 'a probe row\'s type'), key: str(r['key'], 'a probe row\'s key'),
      captured: bool(r['captured'], 'a probe row\'s captured'), ready: bool(r['ready'], 'a probe row\'s ready'), stale: bool(r['stale'], 'a probe row\'s stale'),
      pixel_hash: optStr(r['pixel_hash'], 'a probe row\'s pixel_hash'), grid: optStr(r['grid'], 'a probe row\'s grid'),
    };
  });
}
export function probeIn(f: ViewFrame, id: string, what: string): ProbeRow {
  const r = probesOf(f, what).find((p) => p.id === id);
  expect(r, `${what}: frame ${f.frame} reports the probe ${id}`).toBeDefined();
  return r!;
}
export function environmentOf(f: ViewFrame, what: string): { key: string; filter: string; built: boolean; pixel_hash: string } {
  const e = obj(f.raw['environment'], `${what}: frame ${f.frame} reports its environment`);
  return { key: str(e['key'], 'environment.key'), filter: str(e['filter'], 'environment.filter'), built: bool(e['built'], 'environment.built'), pixel_hash: str(e['pixel_hash'], 'environment.pixel_hash') };
}
export function probePointsOf(f: ViewFrame, what: string): ProbePoint[] {
  return arr(f.raw['probe_points'], `${what}: frame ${f.frame} reports its probe points`).map((v, i) => {
    const r = obj(v, `${what}: probe_points[${i}]`);
    const refl = obj(r['reflection'], `${what}: probe_points[${i}].reflection`);
    const weights = new Map(Object.entries(obj(refl['weights'], 'reflection.weights')).map(([k, w]) => [k, num(w, `weight of ${k}`)]));
    const lookup = new Map(Object.entries(obj(refl['lookup'], 'reflection.lookup')).map(([k, d]) => [k, rgb(d, `lookup of ${k}`)]));
    const at = arr(r['at'], 'probe point at').map((x) => num(x, 'probe point at')) as [number, number];
    return {
      at, position: rgb(r['position'], 'position'), normal: rgb(r['normal'], 'normal'), weights, environment: num(refl['environment'], 'reflection.environment'),
      lookup, irradiance: r['irradiance'] === null || r['irradiance'] === undefined ? null : rgb(r['irradiance'], 'irradiance'),
    };
  });
}
export function clustersOf(f: ViewFrame, what: string): string[] {
  return arr(f.raw['clusters'], `${what}: frame ${f.frame} reports its clusters`).map((c, i) => {
    const o = obj(c, `${what}: clusters[${i}]`);
    const lights = arr(o['lights'], 'a cluster\'s lights').map((l) => str(obj(l, 'a cluster light')['light'], 'a cluster light\'s id'));
    return `${JSON.stringify(o['cluster'])}: ${lights.join(',')}`;
  });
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
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const p = pixel(x, y); raw.set(p, y * (width * 3 + 1) + 1 + x * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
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
export const srgbToLinear = (c: number): number => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const rad = (d: number): number => (d * Math.PI) / 180;
export const angleBetween = (a: V3, b: V3): number => Math.acos(Math.min(1, Math.max(-1, dot(unit(a), unit(b))))) * 180 / Math.PI;

export interface Pinhole { position: V3; target: V3; fov: number; size: [number, number] }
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
export function exitBox(o: V3, d: V3, lo: V3, hi: V3): { t: number; axis: number } {
  let t = Infinity; let axis = -1;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]!) < 1e-12) continue;
    const s = ((d[k]! > 0 ? hi[k]! : lo[k]!) - o[k]!) / d[k]!;
    if (s < t) { t = s; axis = k; }
  }
  return { t, axis };
}

export const ATMOSPHERE = {
  rayleigh: [5.80e-6, 13.56e-6, 33.1e-6] as V3, rayleighH: 8_000,
  mieScattering: 3.996e-6, mieAbsorption: 4.40e-6, mieH: 1_200,
  ozone: [0.650e-6, 1.881e-6, 0.085e-6] as V3, ozoneCenter: 25_000, ozoneWidth: 30_000, top: 60_000,
};
export function zenithTransmittance(ozoneWidth = ATMOSPHERE.ozoneWidth): V3 {
  const a = ATMOSPHERE; const steps = 600_000; const dh = a.top / steps;
  const tau: V3 = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const h = (i + 0.5) * dh;
    const r = Math.exp(-h / a.rayleighH); const m = Math.exp(-h / a.mieH);
    const o = Math.max(0, 1 - Math.abs(h - a.ozoneCenter) / (ozoneWidth / 2));
    for (let c = 0; c < 3; c++) tau[c] = tau[c]! + (a.rayleigh[c]! * r + (a.mieScattering + a.mieAbsorption) * m + a.ozone[c]! * o) * dh;
  }
  return tau.map((t) => Math.exp(-t)) as V3;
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
export function bake(bin: string, out: string, doc: string, probe: string, planted?: GpuPlanted): { inputs: LightInputs; grid: { sha: string; path: string } } {
  const [reply] = runGpu(bin, out, [lightInputsCall(doc, probe)], planted);
  const inputs = lightInputsOf(reply!, out, `light_inputs of ${probe}`);
  return { inputs, grid: writeNamed(out, runLightJob(inputs.params, inputs.scene, inputs.probe), 'grid') };
}
export interface Grid { cells: [number, number, number]; lo: V3; hi: V3; values: Float32Array }
export function readGrid(bytes: Buffer): Grid {
  const len = bytes.readUInt32LE(0);
  const head = obj(JSON.parse(bytes.subarray(4, 4 + len).toString('utf8')) as JsonValue, 'the grid\'s head');
  const cells = arr(head['cells'], 'cells').map((c) => num(c, 'a cell count')) as [number, number, number];
  const bounds = obj(head['bounds'], 'bounds');
  const body = bytes.subarray(4 + len);
  const values = new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.length));
  return { cells, lo: rgb(bounds['min'], 'bounds.min'), hi: rgb(bounds['max'], 'bounds.max'), values };
}
export function shIrradiance(sh: ArrayLike<number>, n: V3): V3 {
  const out: V3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const b = (k: number): number => sh[c * 4 + k]!;
    out[c] = Math.PI * 0.282095 * b(0) + ((2 * Math.PI) / 3) * 0.488603 * (b(1) * n[1] + b(2) * n[2] + b(3) * n[0]);
  }
  return out;
}
export function gridIrradiance(g: Grid, p: V3, n: V3): V3 {
  const f = [0, 1, 2].map((k) => Math.min(Math.max(((p[k]! - g.lo[k]!) / (g.hi[k]! - g.lo[k]!)) * g.cells[k]! - 0.5, 0), g.cells[k]! - 1));
  const i0 = f.map((x) => Math.floor(x)); const w = f.map((x, k) => x - i0[k]!);
  const out: V3 = [0, 0, 0];
  for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
    const ix = Math.min(i0[0]! + dx, g.cells[0] - 1); const iy = Math.min(i0[1]! + dy, g.cells[1] - 1); const iz = Math.min(i0[2]! + dz, g.cells[2] - 1);
    const weight = (dx ? w[0]! : 1 - w[0]!) * (dy ? w[1]! : 1 - w[1]!) * (dz ? w[2]! : 1 - w[2]!);
    const cell = (iz * g.cells[1] + iy) * g.cells[0] + ix;
    const e = shIrradiance(g.values.subarray(cell * 12, cell * 12 + 12), n);
    for (let c = 0; c < 3; c++) out[c] = out[c]! + weight * e[c]!;
  }
  return out;
}

export const ROOMS = {
  size: [480, 320] as [number, number], spacing: 0.5,
  lamp: [-2, 2.2, 0] as V3, power: 2_000,
  cam: { position: [0, 14, 3] as V3, target: [0, 0, 0] as V3, fov: 55, size: [480, 320] as [number, number] } as Pinhole,
};
export function roomsDoc(opts: { bakeJob?: string; probe?: boolean; extraItems?: Record<string, JsonObject>; id?: string } = {}): JsonObject {
  const wall = { material: 'wall' };
  const items: Record<string, JsonObject> = {
    cam: camera(ROOMS.cam.position, ROOMS.cam.target, ROOMS.cam.fov), sky: DARK_SKY, wall: matte(0.7), red: matte(0.6, { base_color: [0.7, 0.15, 0.1, 1] }),
    floor: box([8.6, 0.2, 4.4], [0.1, -0.1, 0], wall),
    wall_w: box([0.2, 3, 4.4], [-4.1, 1.5, 0], wall), wall_e: box([0.2, 3, 4.4], [4.3, 1.5, 0], wall), wall_m: box([0.2, 3, 4.4], [0.1, 1.5, 0], wall),
    wall_n: box([8.6, 3, 0.2], [0.1, 1.5, -2.1], wall), wall_s: box([8.6, 3, 0.2], [0.1, 1.5, 2.1], wall),
    crate: box([0.8, 0.8, 0.8], [-3, 0.4, -1], { material: 'red' }),
    lamp: point(ROOMS.power, ROOMS.lamp, { range: 60 }),
    ...opts.extraItems,
  };
  if (opts.probe !== false) items['grid'] = irradianceProbe([0.1, 1.5, 0], [8, 3, 4], { spacing: ROOMS.spacing, bounces: 2, rays: 256, include: 'statics', bake: opts.bakeJob ?? 'bake.rooms' });
  return sessionDoc(opts.id ?? 'rooms', ROOMS.size, items, { collections: { statics: { members: ['floor', 'wall_w', 'wall_e', 'wall_m', 'wall_n', 'wall_s', 'crate'] } } });
}
export const FLOOR_LIT: V3[] = [[-3.15, 0, 1.25], [-3.15, 0, 0.25], [-2.15, 0, 1.25], [-2.15, 0, 0.25], [-2.15, 0, -1.25], [-1.65, 0, 0.75], [-1.15, 0, -0.75], [-1.15, 0, 1.25], [-0.65, 0, 0.25], [-0.65, 0, -1.25]];
export const FLOOR_DARK: V3[] = [[0.35, 0, 0.25], [0.35, 0, -1.25], [0.85, 0, 0.75], [1.85, 0, -0.25], [3.35, 0, 1.25]];

export const HALL = {
  size: [320, 200] as [number, number], lo: [-5, 0, -6] as V3, hi: [5, 4, 6] as V3,
  window: { x: [-1.5, 1.5] as [number, number], y: [1.5, 3.2] as [number, number], z: [6, 6.2] as [number, number] },
  elevation: 35,
  cam: { position: [4.5, 1.8, -5.5] as V3, target: [0, 1.5, 3] as V3, fov: 70, size: [320, 200] as [number, number] } as Pinhole,
};
export function hallDoc(opts: { shafts?: JsonObject; items?: Record<string, JsonObject>; channels?: JsonObject[]; id?: string } = {}): JsonObject {
  const wall = { material: 'wall' }; const w = HALL.window;
  const items: Record<string, JsonObject> = {
    cam: camera(HALL.cam.position, HALL.cam.target, HALL.cam.fov),
    sky: physicalSky({ fog: [0.6, 0.6, 0.6], fog_density: 0.04, fog_height: { top: 8, density: 0.08 }, shafts: opts.shafts ?? { lights: 'key', steps: 24, resolution: 'half', phase: 0.3 } }),
    wall: matte(0.6),
    floor: box([10.4, 0.2, 12.4], [0, -0.1, 0], wall), ceiling: box([10.4, 0.2, 12.4], [0, 4.1, 0], wall),
    wall_w: box([0.2, 4.2, 12.4], [-5.1, 2, 0], wall), wall_e: box([0.2, 4.2, 12.4], [5.1, 2, 0], wall), wall_n: box([10.4, 4.2, 0.2], [0, 2, -6.1], wall),
    south_l: box([3.7, 4.2, 0.2], [-3.35, 2, 6.1], wall), south_r: box([3.7, 4.2, 0.2], [3.35, 2, 6.1], wall),
    south_low: box([3, w.y[0], 0.2], [0, w.y[0] / 2, 6.1], wall), south_high: box([3, 4.2 - w.y[1], 0.2], [0, (4.2 + w.y[1]) / 2, 6.1], wall),
    sun: sun(80_000, toward(HALL.elevation), { shadow: true }),
    ...opts.items,
  };
  return sessionDoc(opts.id ?? 'hall', HALL.size, items, opts.channels ? { channels: Object.fromEntries(opts.channels.map((c, i) => [`ch${i}`, c])) } : {});
}
export const HALL_LOOK = look('filmic', 12);
export function sunlitInHall(p: V3, grow: number): boolean {
  const e = rad(HALL.elevation); const l: V3 = [0, Math.sin(e), Math.cos(e)]; const w = HALL.window;
  return w.z.every((z) => {
    const t = (z - p[2]) / l[2]; const x = p[0] + t * l[0]; const y = p[1] + t * l[1];
    return t > 0 && x > w.x[0] - grow && x < w.x[1] + grow && y > w.y[0] - grow && y < w.y[1] + grow;
  });
}

export const HOUSE = { size: [400, 250] as [number, number], fps: 2, nightLook: look('filmic', 1.5) };
export function houseNightDoc(screen: string): JsonObject {
  const h = 2.7; const wall = { material: 'wall' }; const floor = { material: 'floor' };
  const items: Record<string, JsonObject> = {
    cam: camera([9.5, 4.2, 14], [0, 1.1, 0], 40),
    sky: { kind: 'sky@1', params: { top: [0.01, 0.015, 0.05, 1], low: [0.03, 0.04, 0.09, 1], ambient_top: [0.05, 0.07, 0.14], ambient_low: [0.02, 0.02, 0.03] } },
    wall: matte(0.6), floor: matte(0.6), wood: matte(0.35), ground_mat: matte(0.25), chrome: mirrorish(),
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
    vase: sphere(0.25, [-3.6, 1.0, -2], { material: 'chrome' }),
    shade_l: box([0.3, 0.3, 0.3], [-2.5, 2.2, 0], { material: 'shade_mat' }), shade_r: box([0.3, 0.3, 0.3], [2.5, 2.2, 0], { material: 'shade_mat' }),
    lamp_l: point(900, [-2.5, 1.9, 0], { shadow: true, radius: 0.05, range: 9 }),
    lamp_r: point(900, [2.5, 1.9, 0], { shadow: true, radius: 0.05, range: 9 }),
    down_l: spot(1500, [-3.6, 2.6, -2], [-90, 0, 0], { shadow: true, inner: 25, outer: 35, range: 6 }),
    tv: area(400, [3.6, 1.3, -3.9], [0, 0, 0], { size: [1.2, 0.7], emission: screen, emission_size: 64 }),
    probe_l: reflectionProbe([-2.5, 1.35, 0], [4.8, 2.7, 7.8], { reflection: { parallax: 'box', resolution: 128 } }),
    probe_r: reflectionProbe([2.5, 1.35, 0], [4.8, 2.7, 7.8], { reflection: { parallax: 'box', resolution: 128 } }),
  };
  const channels = { flicker: linearChannel('items/lamp_r/params/power', 900, 300, 60), drift: linearChannel('items/cam/params/position/0', 9.5, 6.5, 60) };
  return sessionDoc('house-night', HOUSE.size, items, { channels, light_policy: { shadowed: { spots: 2, points: 2 } } });
}
export const SCREEN = { width: 64, height: 36, a: [230, 140, 40] as V3, b: [30, 80, 220] as V3, split: 48 };
export function screenPng(): Buffer {
  return encodePng(SCREEN.width, SCREEN.height, (x) => (x < SCREEN.split ? SCREEN.a : SCREEN.b));
}
export function screenMeanLinear(): V3 {
  const k = SCREEN.split / SCREEN.width;
  return [0, 1, 2].map((c) => k * srgbToLinear(SCREEN.a[c]!) + (1 - k) * srgbToLinear(SCREEN.b[c]!)) as V3;
}
