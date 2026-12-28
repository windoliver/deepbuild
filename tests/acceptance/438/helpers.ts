import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type V2 = [number, number];
export type V4 = [number, number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const SUITE = HERE;

export const AC = {
  1: 'AC1 #438.0422de39',
  2: 'AC2 #438.69e3e6aa',
  3: 'AC3 #438.02977eb0',
  4: 'AC4 #438.0e774ada',
  5: 'AC5 #438.465a11ad',
} as const;

export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(typeof value === 'object' && value !== null && !Array.isArray(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value)}`).toBe('string');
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
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these frames on macOS's Metal device; this is ${process.platform}`);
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
const RUN_BIN_PREFIX = 'deep-438-bin-run-';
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-438-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted = 'simplify_keeps_falling_level' | 'collection_proxy_ignores_member_edit' | 'merge_shares_by_positions' | 'probe_copies_reported_errors';

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

export const LOOK: JsonObject = {
  id: 'look-438', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #438 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export const SIZE: [number, number] = [320, 240];
export const FOV = 40;
export const FPS = 32;
export function sessionDoc(id: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #438 acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const material = (base: V3, roughness: number): JsonObject => ({ kind: 'material@1', params: { base_color: [...base, 1], roughness } });
export const sun = (illuminance: number): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: true, priority: 10 }, at: { rot: [-35, 20, 0] } });
export const cameraOnZ = (z: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, z], target: [0, 0, 0], fov: FOV, near: 0.05, far: 400 } });
export const pxPerMetreAt = (distance: number): number => (Math.max(SIZE[0], SIZE[1]) / 2) / (distance * Math.tan((FOV * Math.PI) / 360));

export interface Sweep { values: number[]; leg: number; last: number }
export function sweep(out: number[]): Sweep {
  const leg = out.length - 1;
  const f = out.map((v) => Math.fround(v));
  return { values: [...f, ...f.slice(0, leg).reverse()], leg, last: 2 * leg };
}
export function holdChannel(target: string, values: number[]): JsonObject {
  const keys: JsonObject = {};
  values.forEach((value, n) => {
    const t = n === 0 ? '0s' : `${(Math.floor(((2 * n - 1) * 100_000) / (2 * FPS)) / 100_000).toFixed(5)}s`;
    keys[`k${String(n).padStart(4, '0')}`] = { t, value, interp: 'hold' };
  });
  return { target, type: 'f32', keys };
}

export interface LodRow { item: string | null; collection: string | null; bands: string[]; blend: { level: number; of: number } | null; level: number | null; errors_px: number[] | null; triangles: number | null; stale: boolean | null; raw: JsonObject }
export interface Frame3 { frame: number; pixel_hash: string | null; final: string | null; lod: LodRow[] | null }
function lodRow(v: JsonValue, at: string): LodRow {
  const o = obj(v, at);
  const blend = o['blend'] === null || o['blend'] === undefined ? null : obj(o['blend'], `${at}.blend`);
  const opt = (k: string): number | null => (o[k] === undefined || o[k] === null ? null : num(o[k], `${at}.${k}`));
  return {
    item: typeof o['item'] === 'string' ? o['item'] : null,
    collection: typeof o['collection'] === 'string' ? o['collection'] : null,
    bands: arr(o['bands'], `${at}.bands`).map((b, i) => str(b, `${at}.bands[${i}]`)),
    blend: blend ? { level: num(blend['level'], `${at}.blend.level`), of: num(blend['of'], `${at}.blend.of`) } : null,
    level: opt('level'),
    errors_px: o['errors_px'] === null || o['errors_px'] === undefined ? null : arr(o['errors_px'], `${at}.errors_px`).map((e, i) => num(e, `${at}.errors_px[${i}]`)),
    triangles: opt('triangles'),
    stale: typeof o['stale'] === 'boolean' ? o['stale'] : null,
    raw: o,
  };
}
export function framesOf(reply: JsonObject, what: string): Frame3[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((v, i): Frame3 => {
    const f = obj(v, `${what}: frames[${i}]`); const at = `${what}: frame ${String(f['frame'])}`;
    return {
      frame: num(f['frame'], `${at}.frame`),
      pixel_hash: typeof f['pixel_hash'] === 'string' ? f['pixel_hash'] : null,
      final: typeof f['final'] === 'string' ? f['final'] : null,
      lod: f['lod'] === undefined ? null : arr(f['lod'], `${at}.lod`).map((r, j) => lodRow(r, `${at}.lod[${j}]`)),
    };
  });
}
export interface View3d { doc: string; frames?: number; from?: number; capture?: 'every' | number[]; targets?: 'final'[]; assets?: Record<string, string> }
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', look: LOOK, size: SIZE, fps: FPS, lod: true, ...(v as unknown as JsonObject) });
export function oneFrame(bin: string, out: string, v: View3d, planted?: GpuPlanted): Frame3 {
  const [r] = runGpu(bin, out, [view3dCall({ ...v, frames: 1, capture: [0], targets: ['final'] })], planted);
  const frames = framesOf(r!, `view3d of ${v.doc}`);
  expect(frames.length, `view3d of ${v.doc}: one frame`).toBe(1);
  return frames[0]!;
}
export function collectionRow(f: Frame3, name: string, out: string[]): LodRow | null {
  if (f.lod === null) { out.push(`frame ${f.frame} carries no lod report`); return null; }
  const r = f.lod.find((x) => x.collection === name);
  if (!r) out.push(`frame ${f.frame}'s lod report has no row for the collection ${name}: ${shown(f.lod.map((x) => x.raw))}`);
  return r ?? null;
}
export function itemRow(f: Frame3, item: string, out: string[]): LodRow | null {
  if (f.lod === null) { out.push(`frame ${f.frame} carries no lod report`); return null; }
  const r = f.lod.find((x) => x.item === item);
  if (!r) out.push(`frame ${f.frame}'s lod report has no row for ${item}`);
  return r ?? null;
}

interface GltfDoc { accessors: JsonObject[]; bufferViews: JsonObject[]; buffers: Buffer[]; json: JsonObject }
export function readGltf(path: string): GltfDoc {
  const json = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path);
  const buffers = arr(json['buffers'], `${path}: buffers`).map((b, i) => {
    const uri = str(obj(b, `${path}: buffers[${i}]`)['uri'], `${path}: buffers[${i}].uri`);
    const comma = uri.indexOf(',');
    return uri.startsWith('data:') ? Buffer.from(uri.slice(comma + 1), 'base64') : readFileSync(join(dirname(path), uri));
  });
  return { json, buffers, accessors: arr(json['accessors'], `${path}: accessors`).map((a, i) => obj(a, `accessors[${i}]`)), bufferViews: arr(json['bufferViews'], `${path}: bufferViews`).map((v, i) => obj(v, `bufferViews[${i}]`)) };
}
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
export function accessorRows(g: GltfDoc, index: number): number[][] {
  const a = g.accessors[index]!;
  const view = g.bufferViews[num(a['bufferView'], `accessor ${index}.bufferView`)]!;
  const buf = g.buffers[num(view['buffer'], 'bufferView.buffer')]!;
  const type = num(a['componentType'], 'componentType'); const width = WIDTH[str(a['type'], 'type')]!; const size = BYTES[type]!;
  const stride = typeof view['byteStride'] === 'number' ? view['byteStride'] : width * size;
  const base = (typeof view['byteOffset'] === 'number' ? view['byteOffset'] : 0) + (typeof a['byteOffset'] === 'number' ? a['byteOffset'] : 0);
  const normalized = a['normalized'] === true;
  const read = (at: number): number => {
    switch (type) {
      case 5126: return buf.readFloatLE(at);
      case 5125: return buf.readUInt32LE(at);
      case 5123: return normalized ? buf.readUInt16LE(at) / 65535 : buf.readUInt16LE(at);
      case 5121: return normalized ? buf.readUInt8(at) / 255 : buf.readUInt8(at);
      case 5122: return normalized ? Math.max(buf.readInt16LE(at) / 32767, -1) : buf.readInt16LE(at);
      default: return normalized ? Math.max(buf.readInt8(at) / 127, -1) : buf.readInt8(at);
    }
  };
  const rows: number[][] = [];
  for (let i = 0; i < num(a['count'], 'count'); i++) {
    const row: number[] = [];
    for (let c = 0; c < width; c++) row.push(read(base + i * stride + c * size));
    rows.push(row);
  }
  return rows;
}

export function gltfBytes(attributes: { POSITION: V3[]; NORMAL?: V3[]; TEXCOORD_0?: V2[]; COLOR_0?: V4[] }, indices: number[], name: string): Buffer {
  const parts: Buffer[] = []; const views: JsonObject[] = []; const accessors: JsonObject[] = []; const attrs: JsonObject = {};
  let offset = 0;
  const add = (rows: number[][], type: string, componentType: number, bounds: boolean): number => {
    const size = componentType === 5126 ? 4 : 4;
    const b = Buffer.alloc(rows.length * rows[0]!.length * size);
    rows.flat().forEach((v, i) => { if (componentType === 5126) b.writeFloatLE(v, i * 4); else b.writeUInt32LE(v, i * 4); });
    views.push({ buffer: 0, byteOffset: offset, byteLength: b.length });
    const acc: JsonObject = { bufferView: views.length - 1, componentType, count: rows.length, type };
    if (bounds) {
      acc['min'] = [0, 1, 2].map((c) => Math.min(...rows.map((r) => Math.fround(r[c]!))));
      acc['max'] = [0, 1, 2].map((c) => Math.max(...rows.map((r) => Math.fround(r[c]!))));
    }
    accessors.push(acc); parts.push(b); offset += b.length;
    return accessors.length - 1;
  };
  attrs['POSITION'] = add(attributes.POSITION, 'VEC3', 5126, true);
  if (attributes.NORMAL) attrs['NORMAL'] = add(attributes.NORMAL, 'VEC3', 5126, false);
  if (attributes.TEXCOORD_0) attrs['TEXCOORD_0'] = add(attributes.TEXCOORD_0, 'VEC2', 5126, false);
  if (attributes.COLOR_0) attrs['COLOR_0'] = add(attributes.COLOR_0, 'VEC4', 5126, false);
  const idx = add(indices.map((i) => [i]), 'SCALAR', 5125, false);
  const bin = Buffer.concat(parts);
  return Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }],
    meshes: [{ primitives: [{ attributes: attrs, indices: idx, mode: 4 }] }],
    buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${bin.toString('base64')}` }],
    bufferViews: views, accessors,
  }));
}

export interface Rock { positions: V3[]; indices: number[] }
export function rock(depth: number, bump: number): Rock {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts: V3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  let faces: V3[] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
  verts = verts.map(unit);
  for (let d = 0; d < depth; d++) {
    const mid = new Map<string, number>();
    const m = (a: number, b: number): number => {
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      let i = mid.get(k);
      if (i === undefined) { const p = verts[a]!; const q = verts[b]!; i = verts.push(unit([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2])) - 1; mid.set(k, i); }
      return i;
    };
    faces = faces.flatMap(([a, b, c]) => { const ab = m(a, b); const bc = m(b, c); const ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]] as V3[]; });
  }
  const positions = verts.map((v) => { const r = 1 + bump * Math.sin(5 * v[0]) * Math.sin(5 * v[1]) * Math.sin(5 * v[2]); return [Math.fround(v[0] * r), Math.fround(v[1] * r), Math.fround(v[2] * r)] as V3; });
  return { positions, indices: faces.flat() };
}
export const rockGltf = (r: Rock): Buffer => gltfBytes({ POSITION: r.positions }, r.indices, 'rock');
export function largestSide(positions: V3[]): number {
  let side = 0;
  for (let c = 0; c < 3; c++) side = Math.max(side, Math.max(...positions.map((p) => p[c]!)) - Math.min(...positions.map((p) => p[c]!)));
  return side;
}

export interface Simplified { sha: string; path: string; triangles: number[]; lod_errors: number[]; levelIndices: number[][]; reply: JsonObject }
export function simplifiedOf(reply: JsonObject, out: string, what: string): Simplified {
  answered(reply, what);
  const sha = str(reply['sha256'], `${what}: sha256`);
  expect(sha, `${what}: sha256`).toMatch(SHA);
  const path = join(out, `${sha}.gltf`);
  expect(sha256(readFileSync(path)), `${what}: ${sha}.gltf hashes to its name`).toBe(sha);
  const g = readGltf(path);
  const prim = obj(arr(obj(arr(g.json['meshes'], 'meshes')[0], 'meshes[0]')['primitives'], 'primitives')[0], 'primitives[0]');
  const full = accessorRows(g, num(prim['indices'], 'primitives[0].indices')).map((r) => r[0]!);
  const extra = obj(obj(prim['extras'], `${what}: primitives[0].extras`)['lod'], `${what}: primitives[0].extras.lod`);
  const levels = arr(extra['levels'], `${what}: extras.lod.levels`).map((l, i) => accessorRows(g, num(obj(l, `extras.lod.levels[${i}]`)['indices'], `extras.lod.levels[${i}].indices`)).map((r) => r[0]!));
  return {
    sha, path, reply,
    triangles: arr(reply['levels'], `${what}: levels`).map((l, i) => num(obj(l, `${what}: levels[${i}]`)['triangles'], `${what}: levels[${i}].triangles`)),
    lod_errors: arr(reply['lod_errors'], `${what}: lod_errors`).map((e, i) => num(e, `${what}: lod_errors[${i}]`)),
    levelIndices: [full, ...levels],
  };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: V3, d: V3, s: number): V3 => [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s];
function closestOnTriangle(p: V3, a: V3, b: V3, c: V3): V3 {
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return along(a, ab, d1 / (d1 - d3));
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return along(a, ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const denom = 1 / (va + vb + vc);
  return [a[0] + ab[0] * vb * denom + ac[0] * vc * denom, a[1] + ab[1] * vb * denom + ac[1] * vc * denom, a[2] + ab[2] * vb * denom + ac[2] * vc * denom];
}
interface Tri { a: V3; b: V3; c: V3; centre: V3; radius: number }
function trianglesOf(positions: V3[], indices: number[]): Tri[] {
  const out: Tri[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = positions[indices[i]!]!; const b = positions[indices[i + 1]!]!; const c = positions[indices[i + 2]!]!;
    const centre: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    out.push({ a, b, c, centre, radius: Math.max(...[a, b, c].map((v) => Math.sqrt(dot(sub(v, centre), sub(v, centre))))) });
  }
  return out;
}
function distanceToSurface(p: V3, tris: Tri[]): number {
  let best = Infinity;
  for (const t of tris) {
    const reach = Math.sqrt(dot(sub(p, t.centre), sub(p, t.centre))) - t.radius;
    if (reach >= best) continue;
    const q = closestOnTriangle(p, t.a, t.b, t.c);
    best = Math.min(best, Math.sqrt(dot(sub(p, q), sub(p, q))));
  }
  return best;
}
function samplesOf(tris: Tri[]): V3[] {
  const out: V3[] = [];
  for (const t of tris) {
    for (const [u, v] of [[1 / 3, 1 / 3], [0.5, 0], [0, 0.5], [0.5, 0.5]] as const) {
      out.push(along(along(t.a, sub(t.b, t.a), u), sub(t.c, t.a), v));
    }
  }
  return out;
}
export function twoSidedDistance(positions: V3[], full: number[], level: number[]): number {
  const fullTris = trianglesOf(positions, full); const levelTris = trianglesOf(positions, level);
  let largest = 0;
  const used = new Set(full);
  for (const p of [...positions.filter((_, i) => used.has(i)), ...samplesOf(fullTris)]) largest = Math.max(largest, distanceToSurface(p, levelTris));
  for (const p of samplesOf(levelTris)) largest = Math.max(largest, distanceToSurface(p, fullTris));
  return largest;
}

export interface Image { width: number; height: number; rgba: Uint8Array }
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
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      line[i] = (filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
export function readFinal(out: string, f: Frame3, what: string): Image {
  expect(f.final, `${what}: the final target is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${f.final}.png`));
  expect(sha256(file), `${what}: the final target hashes to its name`).toBe(f.final);
  return decodePng(file);
}
function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), body])) >>> 0, 0);
  return Buffer.concat([head, body, crc]);
}
function rows(image: Image): Buffer {
  const raw = Buffer.alloc((image.width * 3 + 1) * image.height);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    const o = (y * image.width + x) * 4; const r = y * (image.width * 3 + 1) + 1 + x * 3;
    raw[r] = image.rgba[o]!; raw[r + 1] = image.rgba[o + 1]!; raw[r + 2] = image.rgba[o + 2]!;
  }
  return deflateSync(raw, { level: 9 });
}
function ihdr(width: number, height: number): Buffer {
  const h = Buffer.alloc(13); h.writeUInt32BE(width, 0); h.writeUInt32BE(height, 4); h[8] = 8; h[9] = 2;
  return h;
}
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function encodePng(image: Image): Buffer {
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr(image.width, image.height)), chunk('IDAT', rows(image)), chunk('IEND', new Uint8Array(0))]);
}
export function encodeApng(frames: Image[], fps: number): Buffer {
  const { width, height } = frames[0]!;
  const actl = Buffer.alloc(8); actl.writeUInt32BE(frames.length, 0); actl.writeUInt32BE(0, 4);
  const parts: Buffer[] = [SIGNATURE, chunk('IHDR', ihdr(width, height)), chunk('acTL', actl)];
  let seq = 0;
  frames.forEach((f, i) => {
    const fctl = Buffer.alloc(26);
    fctl.writeUInt32BE(seq++, 0); fctl.writeUInt32BE(width, 4); fctl.writeUInt32BE(height, 8);
    fctl.writeUInt16BE(1, 20); fctl.writeUInt16BE(fps, 22);
    parts.push(chunk('fcTL', fctl));
    const data = rows(f);
    if (i === 0) parts.push(chunk('IDAT', data));
    else { const s = Buffer.alloc(4); s.writeUInt32BE(seq++, 0); parts.push(chunk('fdAT', Buffer.concat([s, data]))); }
  });
  parts.push(chunk('IEND', new Uint8Array(0)));
  return Buffer.concat(parts);
}
export function sideBySide(images: Image[]): Image {
  const width = images.reduce((s, im) => s + im.width, 0); const height = Math.max(...images.map((im) => im.height));
  const rgba = new Uint8Array(width * height * 4);
  let x0 = 0;
  for (const im of images) {
    for (let y = 0; y < im.height; y++) rgba.set(im.rgba.subarray(y * im.width * 4, (y + 1) * im.width * 4), (y * width + x0) * 4);
    x0 += im.width;
  }
  return { width, height, rgba };
}

export const WALL_BELOW_PX = 64;
export const WALL_MARGIN = 0.1;
export const WALL_SWEEP = sweep(Array.from({ length: 97 }, (_, k) => 6 + 0.25 * k));
export const WALL_WIDTH = 3.4;
export function wallItems(lift = 0): Record<string, JsonObject> {
  const block = (x: number, y: number): JsonObject => ({ kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [x, y, 0] }, material: 'stone' });
  return {
    cam: cameraOnZ(WALL_SWEEP.values[0]!), stone: material([0.6, 0.55, 0.5], 0.8), sun: sun(3),
    w1: block(-1.2, 0), w2: block(0, lift), w3: block(1.2, 0),
  };
}
export const WALL_COLLECTIONS = (): JsonObject => ({ wall: { members: ['w1', 'w2', 'w3'], lod: { below_px: WALL_BELOW_PX, proxy: 'wall-merge', margin: WALL_MARGIN } } });
export function wallSweepDoc(): JsonObject {
  return sessionDoc('wall-sweep-438', wallItems(), { collections: WALL_COLLECTIONS(), channels: { dolly: holdChannel('items/cam/params/position/2', WALL_SWEEP.values) } });
}
export function wallAtDoc(z: number, lift: number): JsonObject {
  const items = wallItems(lift); items['cam'] = cameraOnZ(z);
  return sessionDoc(`wall-${z}-${lift}-438`, items, { collections: WALL_COLLECTIONS() });
}
export const mergeCall = (doc: string, collection: string, id: string): JsonObject => ({ call: 'merge', doc, collection, id });
export function mergedOf(reply: JsonObject, out: string, what: string): { sha: string; path: string } {
  answered(reply, what);
  const sha = str(reply['sha256'], `${what}: sha256`);
  expect(sha, `${what}: sha256`).toMatch(SHA);
  const path = join(out, `${sha}.gltf`);
  expect(sha256(readFileSync(path)), `${what}: ${sha}.gltf hashes to its name`).toBe(sha);
  return { sha, path };
}

export const PLATE_CELLS = 4;
export interface Plate { positions: V3[]; normals: V3[]; uvs: V2[]; colors: V4[]; indices: number[] }
export function plate(uv: (u: number, v: number) => V2, color: (u: number, v: number) => V4): Plate {
  const n = PLATE_CELLS; const p: Plate = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const u = i / n; const v = j / n;
    p.positions.push([Math.fround(0.9 * u - 0.45), Math.fround(0.9 * v - 0.45), 0]); p.normals.push([0, 0, 1]);
    p.uvs.push(uv(u, v).map(Math.fround) as V2); p.colors.push(color(u, v).map(Math.fround) as V4);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i; const b = a + 1; const c = a + n + 1; const d = c + 1;
    p.indices.push(a, b, d, a, d, c);
  }
  return p;
}
export const plateGltf = (p: Plate, name: string): Buffer => gltfBytes({ POSITION: p.positions, NORMAL: p.normals, TEXCOORD_0: p.uvs, COLOR_0: p.colors }, p.indices, name);
export const PLATES: Record<string, { at: V3; plate: Plate }> = {
  a: { at: [-1.5, 0, 0], plate: plate((u, v) => [u, v], (u, v) => [0.8, 0.6 + 0.3 * u, 0.4 + 0.4 * v, 1]) },
  b: { at: [-0.5, 0, 0], plate: plate((u, v) => [1 - u, 0.5 * v], (u, v) => [0.8, 0.6 + 0.3 * u, 0.4 + 0.4 * v, 1]) },
  c: { at: [0.5, 0, 0], plate: plate((u, v) => [u, v], (u, v) => [0.9, 0.3 + 0.5 * u, 0.2 + 0.1 * v, 1]) },
  d: { at: [1.5, 0, 0], plate: plate((u, v) => [u, v], (u, v) => [0.2 + 0.1 * u, 0.4 + 0.2 * v, 0.9, 1]) },
};
export function writePlates(out: string): Record<string, { sha: string; path: string }> {
  const written: Record<string, { sha: string; path: string }> = {};
  for (const [id, m] of Object.entries(PLATES)) {
    const bytes = plateGltf(m.plate, id); const sha = sha256(bytes); const path = join(out, `member-${id}.gltf`);
    writeFileSync(path, bytes); written[id] = { sha, path };
  }
  return written;
}
export const PLATES_CAMERA_Z = 4;
export function platesDoc(shas: Record<string, { sha: string }>, lod: JsonObject | null, z = PLATES_CAMERA_Z): JsonObject {
  const items: Record<string, JsonObject> = { cam: cameraOnZ(z), paint: material([1, 1, 1], 0.7), sun: sun(3) };
  for (const [id, m] of Object.entries(PLATES)) items[id] = { kind: 'mesh.asset@1', params: { sha256: shas[id]!.sha, node: 0 }, at: { pos: m.at }, material: 'paint' };
  return sessionDoc(`plates-${lod === null ? 'members' : 'proxy'}-${z}-438`, items, { collections: { plates: { members: Object.keys(PLATES), ...(lod === null ? {} : { lod }) } } });
}
export function readJsonFile(path: string): JsonValue {
  return JSON.parse(readFileSync(path, 'utf8')) as JsonValue;
}
