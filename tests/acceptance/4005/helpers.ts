import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];
export type Face = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #4005.65ff9735',
  2: 'AC2 #4005.d2a30672',
  3: 'AC3 #4005.e0db4d93',
  4: 'AC4 #4005.ed7b967e',
} as const;
export const TIMEOUT = 7_200_000;
export const OVER_LAMP_POWER = 'exceeds 1.01 × the lamp power';
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
const shown = (v: unknown, max = 1500): string => { const s = JSON.stringify(v) ?? String(v); return tilde(s.length > max ? `${s.slice(0, max)}…` : s); };
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(name)), `${what}: a failure names "${name}"; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}
export const fmt = (x: number): string => String(Number(x.toPrecision(5)));

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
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
    dir = mkdtempSync(join(tmpdir(), 'deep-4005-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (process.platform !== 'darwin') blocked(`a path-traced final traces rays on macOS's Metal device; this is ${process.platform}`);
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4005-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function sub(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}

export type Planted = 'manifold_without_naive_suppression';
function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' }), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
function runFinal(bin: string, out: string, call: JsonObject, planted?: Planted): JsonObject {
  const [adapter, reply] = runGpu(bin, out, [{ call: 'adapter' }, call], planted);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  expect(reply!['code'], `the final was rendered, not refused, failed or blocked: ${shown(reply)}`).toBeUndefined();
  return reply!;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
function look(): JsonObject {
  return {
    id: 'look-4005-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4005 acceptance look: no tone map, an exposure of scale 1.',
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

function sceneDoc(id: string, seed: number, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4005 acceptance fixture.`, size: [64, 64], camera: 'cam', seed, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}
const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
const matte = (rgb: V3): JsonObject => material({ base_color: [...rgb, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 });
const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
const GLASS: JsonObject = material({ base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5, caustics: true });
const glassBall = (radius: number, pos: V3): JsonObject => ({ kind: 'ball@1', params: { radius, segments: 256 }, at: { pos }, material: 'glass' });

export const RADIUS = 0.1;
export const SUN_LUX = 1000;
export const FLOOR_GRID = 256;
export const FLOOR: { item: string; face: Face; grid: Size; area: number } = { item: 'floor', face: '+y', grid: [FLOOR_GRID, FLOOR_GRID], area: (2 * RADIUS) ** 2 };
export function sphereOnFloorDoc(seed: number): JsonObject {
  return sceneDoc('glass-sphere-on-floor', seed, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0.35, 0.7], target: [0, 0.08, 0], fov: 40, near: 0.05, far: 100 } },
    sky: DARK_SKY,
    sun: { kind: 'light.sun@1', params: { illuminance: SUN_LUX, color: [1, 1, 1], angle: 0.5, shadow: true }, at: { rot: [-90, 0, 0] } },
    glass: GLASS, floor_mat: matte([0.8, 0.8, 0.8]),
    sphere: glassBall(RADIUS, [0, 1.5 * RADIUS, 0]),
    floor: box([2 * RADIUS, 0.02, 2 * RADIUS], [0, -0.01, 0], 'floor_mat'),
  });
}

export const LAMP_LUMENS = 800;
export const BOX_GRID = 128;
const HALF = 0.5;
const WALL = 0.02;
export const WALLS: { item: string; face: Face; grid: Size; area: number }[] = [
  { item: 'wall_floor', face: '+y' }, { item: 'wall_ceiling', face: '-y' }, { item: 'wall_west', face: '+x' },
  { item: 'wall_east', face: '-x' }, { item: 'wall_north', face: '+z' }, { item: 'wall_south', face: '-z' },
].map((w) => ({ ...w, face: w.face as Face, grid: [BOX_GRID, BOX_GRID] as Size, area: (2 * HALF) ** 2 }));
export function closedBoxDoc(): JsonObject {
  const c = HALF + WALL / 2; const s = 2 * HALF;
  return sceneDoc('glass-sphere-in-a-closed-box', 4005, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 0.45], target: [0, 0, 0], fov: 60, near: 0.01, far: 100 } },
    sky: DARK_SKY,
    lamp: { kind: 'light.point@1', params: { power: LAMP_LUMENS, color: [1, 1, 1], radius: 0.02, range: 20, shadow: true }, at: { pos: [0, 2 * RADIUS, 0] } },
    glass: GLASS, black: matte([0, 0, 0]),
    sphere: glassBall(RADIUS, [0, 0, 0]),
    wall_floor: box([s, WALL, s], [0, -c, 0], 'black'), wall_ceiling: box([s, WALL, s], [0, c, 0], 'black'),
    wall_west: box([WALL, s, s], [-c, 0, 0], 'black'), wall_east: box([WALL, s, s], [c, 0, 0], 'black'),
    wall_north: box([s, s, WALL], [0, 0, -c], 'black'), wall_south: box([s, s, WALL], [0, 0, c], 'black'),
  });
}

export interface Caustics { enabled: boolean; max_iterations: number; max_chain: number }
export const CAUSTICS: Caustics = { enabled: true, max_iterations: 8, max_chain: 2 };
export interface PathFields { samples: number; unbiased?: boolean; caustics?: Caustics }
function finalCall(doc: string, o: { path: PathFields; size: Size; from: number; store: string; receivers?: { item: string; face: Face; grid: Size }[] }): JsonObject {
  const path: JsonObject = { samples: o.path.samples, ...(o.path.unbiased ? { unbiased: true } : {}), ...(o.path.caustics ? { caustics: { ...o.path.caustics } } : {}) };
  if (o.receivers) path['irradiance'] = o.receivers.map((r) => ({ item: r.item, face: r.face, grid: [...r.grid] }));
  return {
    call: 'view3d', class: 'export', doc, look: look(), size: o.size, fps: 30, from: o.from, frames: 1, capture: 'every',
    targets: ['final', 'linear'], receipt: true, store: o.store, export: { frames: 'path_traced', path },
  };
}
function finalReceipt(reply: JsonObject, what: string): JsonObject {
  return obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
}

export type Irradiance = Float32Array[];
export function irradianceOf(bin: string, out: string, doc: JsonObject, receivers: { item: string; face: Face; grid: Size }[], path: PathFields, planted?: Planted): Irradiance {
  const what = `the irradiance final at ${path.samples} samples${path.caustics ? ' with caustics' : ''}`;
  const reply = runFinal(bin, out, finalCall(writeJson(out, 'doc', doc), { path, size: [16, 16], from: 0, store: sub(out, 'store'), receivers }), planted);
  const read = arr(finalReceipt(reply, what)['irradiance'], `${what}: receipt.final.irradiance`).map((e, i) => obj(e, `${what}: irradiance[${i}]`));
  return receivers.map((r) => {
    const entry = read.find((e) => e['item'] === r.item && e['face'] === r.face);
    expect(entry, `${what}: receipt.final.irradiance holds ${r.item} ${r.face}: ${shown(read)}`).toBeDefined();
    expect(entry!['grid'], `${what}: ${r.item}'s grid is as asked`).toEqual(r.grid);
    const cells = entry!['cells'];
    expect(cells, `${what}: ${r.item}'s cells are written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
    const bytes = readFileSync(join(out, `${String(cells)}.f32`));
    expect(sha256(bytes), `${what}: ${r.item}'s cells file hashes to its name`).toBe(cells);
    expect(bytes.length, `${what}: ${r.item}'s cells hold ${r.grid[0]} × ${r.grid[1]} RGB f32`).toBe(r.grid[0] * r.grid[1] * 12);
    const values = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    expect(values.every((v) => Number.isFinite(v) && v >= 0), `${what}: every ${r.item} cell is finite and at least 0`).toBe(true);
    return values;
  });
}
export function cellLux(cells: Float32Array, k: number): number {
  return (cells[k * 3]! + cells[k * 3 + 1]! + cells[k * 3 + 2]!) / 3;
}
export function channelFlux(cells: Float32Array, area: number, grid: Size, channel: number): number {
  let sum = 0;
  for (let k = 0; k < grid[0] * grid[1]; k++) sum += cells[k * 3 + channel]!;
  return (sum * area) / (grid[0] * grid[1]);
}
export function floorCellsWithin(radius: number): number[] {
  const out: number[] = []; const cell = (2 * RADIUS) / FLOOR_GRID;
  for (let v = 0; v < FLOOR_GRID; v++) for (let u = 0; u < FLOOR_GRID; u++) {
    const x = -RADIUS + (u + 0.5) * cell; const z = -RADIUS + (v + 0.5) * cell;
    if (Math.hypot(x, z) <= radius) out.push(v * FLOOR_GRID + u);
  }
  return out;
}
export function fluxOver(cells: Float32Array, at: number[]): number {
  return at.reduce((sum, k) => sum + cellLux(cells, k), 0) * (FLOOR.area / (FLOOR_GRID * FLOOR_GRID));
}

export function boxFluxFailures(bin: string, out: string, planted?: Planted): string[] {
  const walls = irradianceOf(bin, out, closedBoxDoc(), WALLS, { samples: 256, caustics: CAUSTICS }, planted);
  return [0, 1, 2].flatMap((c) => {
    const total = walls.reduce((sum, cells, i) => sum + channelFlux(cells, WALLS[i]!.area, WALLS[i]!.grid, c), 0);
    const said = `channel ${'rgb'[c]}: ${fmt(total)} lm over the box's six inner faces against the lamp's ${LAMP_LUMENS} lm`;
    if (total > 1.01 * LAMP_LUMENS) return [`${said} ${OVER_LAMP_POWER}`];
    if (total < 0.97 * LAMP_LUMENS) return [`${said} falls under 0.97 × the lamp power, though the black box absorbs all of it`];
    return [];
  });
}

export interface Frame { hash: string; linear: string; final: string }
export function finalFrame(bin: string, out: string, doc: JsonObject, from: number, path: PathFields): Frame {
  const what = `frame ${from} at ${path.samples} samples${path.caustics?.enabled ? ' with path.caustics.enabled true' : ''}`;
  const reply = runFinal(bin, out, finalCall(writeJson(out, 'doc', doc), { path, size: [128, 96], from, store: sub(out, 'store') }));
  const frames = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  const frame = frames.find((f) => f['frame'] === from);
  expect(frame, `${what}: frame ${from} is in the reply`).toBeDefined();
  const hashes = arr(finalReceipt(reply, what)['frame_hashes'], `${what}: final.frame_hashes`);
  expect(hashes.length, `${what}: the receipt holds one frame hash`).toBe(1);
  const hash = String(hashes[0]); const linear = String(frame!['linear']); const final = String(frame!['final']);
  for (const [name, sha] of [['frame hash', hash], ['linear target', linear], ['final target', final]]) expect(sha, `${what}: the ${name} is a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  return { hash, linear, final };
}
