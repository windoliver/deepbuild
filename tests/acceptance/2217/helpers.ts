import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #2217.14dd7d37',
  2: 'AC2 #2217.afd14df3',
  3: 'AC3 #2217.123b0512',
  4: 'AC4 #2217.daa67e1b',
} as const;

export const TIMEOUT = 3_600_000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${shown(v, 200)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v, 600)}`).toBe('string');
  return v as string;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useBinary(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2217-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, exe('deep-gpu'));
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2217-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type Planted = 'penumbra_four_fixed_taps' | 'area_light_skips_horizon_clip' | 'transmission_nearest_level';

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
  const replies = arr(answer['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

export function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash as string}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface F32Image { width: number; height: number; data: Float32Array }
export function readF32(out: string, hash: JsonValue | undefined, size: readonly [number, number], what: string): F32Image {
  const file = readNamed(out, hash, 'f32', what);
  expect(file.length, `${what} holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  const data = new Float32Array(size[0] * size[1] * 4);
  for (let i = 0; i < data.length; i++) data[i] = file.readFloatLE(i * 4);
  return { width: size[0], height: size[1], data };
}
export const at = (im: F32Image, x: number, y: number, c: number): number => im.data[(y * im.width + x) * 4 + c]!;

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let offset = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (offset < file.length) {
    const length = file.readUInt32BE(offset); const type = file.toString('latin1', offset + 4, offset + 8); const body = file.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}; the reader takes 8-bit RGB/RGBA, no interlace`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      let v: number;
      switch (filter) { case 0: v = x; break; case 1: v = x + a; break; case 2: v = x + b; break; case 3: v = x + ((a + b) >> 1); break; case 4: v = x + paeth(a, b, c); break; default: throw Error(`PNG filter ${filter}`); }
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes: Uint8Array): number { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, tail]);
}
export function encodeRgbPng(width: number, height: number, pixel: (x: number, y: number) => V3): Buffer {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = pixel(x, y);
    for (let c = 0; c < 3; c++) raw[y * (width * 3 + 1) + 1 + x * 3 + c] = p[c]!;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))]);
}

export interface Quad { centre: V3; across: V3; along: V3 }
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export function quadGltf(q: Quad): Buffer {
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const positions = corners.flatMap(([a, b]) => [0, 1, 2].map((c) => q.centre[c]! + a * q.across[c]! + b * q.along[c]!));
  const n = unit(cross(q.across, q.along));
  const normals = corners.flatMap(() => n);
  const uvs = corners.flatMap(([a, b]) => [(a + 1) / 2, (1 - b) / 2]);
  const indices = [0, 1, 2, 0, 2, 3];
  const f32 = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
  const u32 = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  const parts = [f32(positions), f32(normals), f32(uvs), u32(indices)];
  let offset = 0;
  const views = parts.map((p) => { const v = { buffer: 0, byteOffset: offset, byteLength: p.length }; offset += p.length; return v; });
  const lo = [0, 1, 2].map((c) => Math.min(...positions.filter((_, i) => i % 3 === c).map(Math.fround)));
  const hi = [0, 1, 2].map((c) => Math.max(...positions.filter((_, i) => i % 3 === c).map(Math.fround)));
  const bin = Buffer.concat(parts);
  return Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'quad' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, mode: 4 }] }],
    buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${bin.toString('base64')}` }],
    bufferViews: views,
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: 6, type: 'SCALAR' },
    ],
  }));
}

export function look(extra: JsonObject = {}): JsonObject {
  return {
    id: 'look-2217', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #2217 acceptance look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    ...extra,
  };
}
export function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #2217 acceptance fixture.`, size, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
const WHITE: JsonObject = material({ base_color: [1, 1, 1, 1], metallic: 0, specular_level: 0, roughness: 1 });
const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
const orthographic = (target: V3, elevation: number, viewWidth: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', target, orbit: { azimuth: 0, elevation, distance: 10 }, view_width: viewWidth } });
const meshItem = (sha: string, mat: string): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha, node: 0 }, at: { pos: [0, 0, 0] }, material: mat });

export interface Side { doc: JsonObject; look: JsonObject }
export const RELATIONS = ['penumbra', 'surface-back', 'blur-ramp'] as const;
export type Relation = (typeof RELATIONS)[number];
export interface Fixture { relation: Relation; size: [number, number]; sides: Record<string, Side>; assets?: Record<string, Buffer> }

export const PENUMBRA_SIZE: [number, number] = [512, 64];
export const PENUMBRA_ROW = 32;
export function penumbraFixture(soft: boolean): Fixture {
  const doc = sceneDoc(`penumbra-2217-${soft ? 'soft' : 'hard'}`, PENUMBRA_SIZE, {
    cam: orthographic([0.7, 0, -1], 90, 2),
    sky: DARK_SKY,
    white: WHITE,
    ground: box([8, 0.2, 8], [0, -0.1, 0], 'white'),
    plate: box([1, 0.02, 1], [0, 1, 0], 'white'),
    key: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], angle: 5, shadow: true }, at: { rot: [-45, 0, 0] } },
  }, soft ? { light_policy: { soft: { method: 'pcss' } } } : {});
  return { relation: 'penumbra', size: PENUMBRA_SIZE, sides: { ground: { doc, look: look() } } };
}

export const PLATE_AWAY = 'away';
export const PLATE_TOWARD = 'toward';
export const RAISED_EV = 10;
export function surfaceBackFixture(power: number): Fixture {
  const away = quadGltf({ centre: [-0.8, 0.8, 0], across: [0.5, 0, 0], along: [0, 0, 0.5] });
  const toward = quadGltf({ centre: [0.8, -0.8, 0], across: [0, 0, 0.5], along: [0.5, 0, 0] });
  const panel = (pos: V3): JsonObject => ({ kind: 'light.area@1', params: { power, color: [1, 1, 1], shape: 'rect', size: [1, 1], range: 20 }, at: { pos, rot: [-90, 0, 0] } });
  const doc = sceneDoc(`surface-back-2217-${power > 0 ? 'lit' : 'dark'}`, [320, 240], {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 2.5], target: [0, 0, 0], fov: 60, near: 0.1, far: 50 } },
    sky: DARK_SKY,
    white: WHITE,
    [PLATE_AWAY]: meshItem(sha256(away), 'white'),
    [PLATE_TOWARD]: meshItem(sha256(toward), 'white'),
    panel: panel([-0.8, 1.8, 0]),
    'panel-twin': panel([0.8, 0.2, 0]),
  });
  return {
    relation: 'surface-back', size: [320, 240], assets: { [sha256(away)]: away, [sha256(toward)]: toward },
    sides: { look: { doc, look: look() }, raised: { doc, look: look({ exposure: -RAISED_EV }) } },
  };
}

export const RAMP_SIZE: [number, number] = [512, 512];
export function blurRampFixture(ramp: boolean): Fixture {
  const pane = quadGltf({ centre: [0, 0, 0], across: [1, 0, 0], along: [0, 1, 0] });
  const map = encodeRgbPng(512, 2, (x) => [255, Math.round((255 * x) / 511), 0]);
  const glass = material({
    base_color: [1, 1, 1, 1], metallic: 0, specular_level: 0, transmission: 1, ior: 1.5,
    ...(ramp ? { roughness: 1, maps: { metallic_roughness: sha256(map) } } : { roughness: 0.5 }),
  });
  const doc = sceneDoc(`blur-ramp-2217-${ramp ? 'ramp' : 'constant'}`, RAMP_SIZE, {
    cam: orthographic([0, 0, 0], 0, 2),
    sky: DARK_SKY,
    bright: material({ base_color: [1, 1, 1, 1], unlit: true }),
    glass,
    backdrop: box([6, 3, 0.2], [0, -1.5, -2.1], 'bright'),
    pane: meshItem(sha256(pane), 'glass'),
  });
  return {
    relation: 'blur-ramp', size: RAMP_SIZE, assets: { [sha256(pane)]: pane, ...(ramp ? { [sha256(map)]: map } : {}) },
    sides: { pane: { doc, look: look() } },
  };
}

export function callsFor(dir: string, f: Fixture): { relation: JsonObject; draws: JsonObject[]; sides: string[] } {
  const assets: Record<string, string> = {};
  for (const [sha, bytes] of Object.entries(f.assets ?? {})) { const path = join(dir, `${sha}.bin`); writeFileSync(path, bytes); assets[sha] = path; }
  const sides: JsonObject = {}; const draws: JsonObject[] = [];
  for (const [name, side] of Object.entries(f.sides)) {
    const doc = join(dir, `${f.relation}-${name}.json`);
    writeFileSync(doc, JSON.stringify(side.doc));
    sides[name] = { doc, look: side.look };
    draws.push({ call: 'view3d', doc, look: side.look, size: f.size, class: 'export', fps: 30, from: 0, frames: 1, capture: 'every', targets: ['final'], ...(f.assets ? { assets } : {}) });
  }
  const relation: JsonObject = { call: 'relation', relation: f.relation, size: f.size, frame: 0, fps: 30, sides, ...(f.assets ? { assets } : {}) };
  return { relation, draws, sides: Object.keys(f.sides) };
}
export function drew(reply: JsonObject, what: string): void {
  answered(reply, what);
  const frames = arr(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame drawn`).toBe(1);
  expect(obj(frames[0], `${what}: frames[0]`)['final'], `${what}: its final target is written`).toMatch(SHA);
}
export function drawsOnBase(bin: string, out: string, f: Fixture): JsonObject {
  const m = callsFor(out, f);
  const replies = runGpu(bin, out, m.draws);
  m.sides.forEach((side, i) => drew(replies[i]!, `${f.relation}: view3d of side ${side}`));
  return m.relation;
}

export interface Held { relation: Relation; result: string; reason: string; sides: Record<string, Record<string, string>>; first: JsonObject | null; reply: JsonObject }
export function heldOf(reply: JsonObject, f: Fixture, what: string): Held {
  answered(reply, what);
  expect(reply['relation'], `${what}: the reply names its relation`).toBe(f.relation);
  const result = str(reply['result'], `${what}: result`);
  const sides: Record<string, Record<string, string>> = {};
  const got = obj(reply['sides'], `${what}: sides`);
  for (const name of Object.keys(f.sides)) {
    const targets = obj(got[name], `${what}: sides.${name}`);
    sides[name] = Object.fromEntries(Object.entries(targets).map(([t, h]) => [t, str(h, `${what}: sides.${name}.${t}`)]));
  }
  return { relation: f.relation, result, reason: typeof reply['reason'] === 'string' ? reply['reason'] : '', sides, first: isObject(reply['first']) ? reply['first'] : null, reply };
}
export function relationOf(bin: string, out: string, f: Fixture, call: JsonObject, planted?: Planted): Held {
  const what = `relation ${f.relation}${planted ? ` under --planted ${planted}` : ''}`;
  return heldOf(runGpu(bin, out, [call], planted)[0]!, f, what);
}
function target(h: Held, side: string, name: string, what: string): string {
  const hash = h.sides[side]?.[name];
  expect(hash, `${what}: side ${side} carries its ${name} target (it has ${Object.keys(h.sides[side] ?? {}).join(', ') || 'none'})`).toMatch(SHA);
  return hash!;
}
export const f32Of = (out: string, h: Held, f: Fixture, side: string, name: string, what: string): F32Image => readF32(out, target(h, side, name, what), f.size, `${what}: ${side}'s ${name} target`);
export const pngOf = (out: string, h: Held, side: string, name: string, what: string): Image => decodePng(readNamed(out, target(h, side, name, what), 'png', `${what}: ${side}'s ${name} target`));
export function numbersIn(text: string): number[] {
  return (text.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? []).map(Number);
}

export interface PenumbraReading { lit: number; values: number; between: number; darkening: number; darkeningAt: number; shadowEnd: number }
export function readPenumbra(im: F32Image, row: number): PenumbraReading {
  const line = Array.from({ length: im.width }, (_, x) => at(im, x, row, 0));
  const endMean = (from: number): number => line.slice(from, from + 32).reduce((s, v) => s + v, 0) / 32;
  const litOnRight = endMean(im.width - 32) >= endMean(0);
  const ordered = litOnRight ? line : [...line].reverse();
  const lit = endMean(litOnRight ? im.width - 32 : 0);
  const shadowEnd = endMean(litOnRight ? 0 : im.width - 32);
  const values = new Set(line).size;
  const between = new Set(line.filter((v) => v > 0.1 * lit && v < 0.9 * lit)).size;
  let best = -Infinity; let darkening = 0; let darkeningAt = -1;
  for (let i = 4; i < ordered.length - 4; i++) {
    const mean = ordered.slice(i - 4, i + 5).reduce((s, v) => s + v, 0) / 9;
    if (best - mean > darkening) { darkening = best - mean; darkeningAt = litOnRight ? i : im.width - 1 - i; }
    best = Math.max(best, mean);
  }
  return { lit, values, between, darkening, darkeningAt, shadowEnd };
}

export function itemsOf(out: string, h: Held, side: string, what: string): string[] {
  const png = pngOf(out, h, side, 'ids', what);
  const table = obj(obj(h.reply['picks'], `${what}: picks`)[side], `${what}: picks.${side}`);
  const items: string[] = [];
  for (let o = 0; o < png.rgba.length; o += 4) {
    const pick = (png.rgba[o]! + png.rgba[o + 1]! * 256 + png.rgba[o + 2]! * 65_536 + png.rgba[o + 3]! * 16_777_216) >>> 0;
    items.push(pick === 0 ? '' : str(table[String(pick)], `${what}: picks.${side}[${pick}]`).replace(/#.*$/, ''));
  }
  return items;
}
export interface PlateReading { pixels: number; largest: number }
export function readPlate(im: F32Image, items: readonly string[], plate: string): PlateReading {
  let pixels = 0; let largest = 0;
  for (let p = 0; p < items.length; p++) {
    if (items[p] !== plate) continue;
    pixels++;
    largest = Math.max(largest, im.data[p * 4]!, im.data[p * 4 + 1]!, im.data[p * 4 + 2]!);
  }
  return { pixels, largest };
}

export const STEP16_SHARE = 2 ** -9;
export const NARROWING = STEP16_SHARE;
export const NEIGHBOUR_SHARE = 0.15;
export const MEASURED_STEP = 0.25;
export function columnWidth(im: F32Image, x: number): { step: number; width: number } {
  let column = Array.from({ length: im.height }, (_, y) => at(im, x, y, 0));
  if (column[0]! > column[column.length - 1]!) column = column.reverse();
  const lo = Math.min(...column); const hi = Math.max(...column);
  const crossing = (t: number): number => {
    const level = lo + t * (hi - lo);
    for (let y = 1; y < column.length; y++) if (column[y]! >= level) return y - 1 + (level - column[y - 1]!) / (column[y]! - column[y - 1]!);
    return column.length - 1;
  };
  return { step: hi - lo, width: crossing(0.9) - crossing(0.1) };
}
export interface RampReading { widths: number[]; problems: { column: number; what: string }[] }
export function readRamp(im: F32Image): RampReading {
  const all = Array.from({ length: im.width }, (_, x) => columnWidth(im, x));
  const stop = all.findIndex((c) => c.step < MEASURED_STEP * all[0]!.step);
  const widths = all.slice(0, stop < 0 ? all.length : stop).map((c) => c.width);
  const problems: { column: number; what: string }[] = [];
  for (let x = 1; x < widths.length; x++) {
    const a = widths[x - 1]!; const b = widths[x]!;
    if (b < a * (1 - NARROWING)) problems.push({ column: x, what: `column ${x} narrows to ${b} px from ${a} px` });
    if (Math.abs(b - a) > NEIGHBOUR_SHARE * Math.max(a, b)) problems.push({ column: x, what: `column ${x} is ${b} px wide, column ${x - 1} ${a} px: more than 15% of the larger apart` });
  }
  return { widths, problems };
}
