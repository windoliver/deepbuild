import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #5815.66233b0b',
  2: 'AC2 #5815.0e455c9e',
  3: 'AC3 #5815.da5fead4',
} as const;

export const TIMEOUT = 3_600_000;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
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
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v, 600)}`).toBe('string');
  return v as string;
}
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;

function inconclusive(reason: string): never {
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
    dir = mkdtempSync(join(tmpdir(), 'deep-5815-bin-'));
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5815-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

type Planted = 'transmission_nearest_level' | 'transmission_coarsest_past_last';

function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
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
function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash as string}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
interface F32Image { width: number; height: number; data: Float32Array }
function readF32(out: string, hash: JsonValue | undefined, size: readonly [number, number], what: string): F32Image {
  const file = readNamed(out, hash, 'f32', what);
  expect(file.length, `${what} holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  const data = new Float32Array(size[0] * size[1] * 4);
  for (let i = 0; i < data.length; i++) data[i] = file.readFloatLE(i * 4);
  return { width: size[0], height: size[1], data };
}
const at = (im: F32Image, x: number, y: number, c: number): number => im.data[(y * im.width + x) * 4 + c]!;

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes: Uint8Array): number { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, tail]);
}
function encodeRgbPng(width: number, height: number, pixel: (x: number, y: number) => V3): Buffer {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = pixel(x, y);
    for (let c = 0; c < 3; c++) raw[y * (width * 3 + 1) + 1 + x * 3 + c] = p[c]!;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))]);
}

function paneGltf(): Buffer {
  const positions = [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]].flat();
  const normals = [0, 1, 2, 3].flatMap(() => [0, 0, 1]);
  const uvs = [[0, 1], [1, 1], [1, 0], [0, 0]].flat();
  const indices = [0, 1, 2, 0, 2, 3];
  const f32 = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
  const u32 = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  const parts = [f32(positions), f32(normals), f32(uvs), u32(indices)];
  let offset = 0;
  const views = parts.map((p) => { const v = { buffer: 0, byteOffset: offset, byteLength: p.length }; offset += p.length; return v; });
  const bin = Buffer.concat(parts);
  return Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'quad' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, mode: 4 }] }],
    buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${bin.toString('base64')}` }],
    bufferViews: views,
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-1, -1, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: 6, type: 'SCALAR' },
    ],
  }));
}

function look(): JsonObject {
  return {
    id: 'look-5815', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #5815 acceptance look.',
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
  };
}
function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #5815 acceptance fixture.`, size, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}
const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });

type Relation = 'blur-ramp' | 'blur-tail' | 'blur-span';
interface Fixture { size: [number, number]; doc: JsonObject; look: JsonObject; assets: Record<string, Buffer> }

const RAMP_SIZE: [number, number] = [512, 512];
export function blurRampFixture(ramp: boolean): Fixture {
  const pane = paneGltf();
  const map = encodeRgbPng(512, 2, (x) => [255, Math.round((255 * x) / 511), 0]);
  const glass = material({
    base_color: [1, 1, 1, 1], metallic: 0, specular_level: 0, transmission: 1, ior: 1.5,
    ...(ramp ? { roughness: 1, maps: { metallic_roughness: sha256(map) } } : { roughness: 0.5 }),
  });
  const doc = sceneDoc(`blur-ramp-5815-${ramp ? 'ramp' : 'constant'}`, RAMP_SIZE, {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [0, 0, 0], orbit: { azimuth: 0, elevation: 0, distance: 10 }, view_width: 2 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    bright: material({ base_color: [1, 1, 1, 1], unlit: true }),
    glass,
    backdrop: { kind: 'mark.box@1', params: { size: [6, 3, 0.2] }, at: { pos: [0, -1.5, -2.1] }, material: 'bright' },
    pane: { kind: 'mesh.asset@1', params: { sha256: sha256(pane), node: 0 }, at: { pos: [0, 0, 0] }, material: 'glass' },
  });
  return { size: RAMP_SIZE, doc, look: look(), assets: { [sha256(pane)]: pane, ...(ramp ? { [sha256(map)]: map } : {}) } };
}

function written(dir: string, f: Fixture): { doc: string; assets: Record<string, string> } {
  const assets: Record<string, string> = {};
  for (const [hash, bytes] of Object.entries(f.assets)) { const path = join(dir, `${hash}.bin`); writeFileSync(path, bytes); assets[hash] = path; }
  const doc = join(dir, 'pane.json');
  writeFileSync(doc, JSON.stringify(f.doc));
  return { doc, assets };
}
export function drawsOnBase(bin: string, out: string, f: Fixture): void {
  const { doc, assets } = written(out, f);
  const [reply] = runGpu(bin, out, [{ call: 'view3d', doc, look: f.look, size: f.size, class: 'export', fps: 30, from: 0, frames: 1, capture: 'every', targets: ['final'], assets }]);
  answered(reply!, 'the fixture: view3d of side pane');
  const frames = arr(reply!['frames'], 'the fixture: frames');
  expect(frames.length, 'the fixture: one frame drawn').toBe(1);
  expect(obj(frames[0], 'the fixture: frames[0]')['final'], 'the fixture: its final target is written').toMatch(SHA);
}

interface Held { relation: Relation; result: string; reason: string; first: JsonObject | null; reply: JsonObject; linear: string }
export function relationsOf(bin: string, out: string, f: Fixture, relations: Relation[], planted?: Planted): Held[] {
  const { doc, assets } = written(out, f);
  const calls = relations.map((relation) => ({ call: 'relation', relation, size: f.size, frame: 0, fps: 30, sides: { pane: { doc, look: f.look } }, assets }));
  return runGpu(bin, out, calls, planted).map((reply, i) => {
    const relation = relations[i]!;
    const what = `relation ${relation}${planted ? ` under --planted ${planted}` : ''}`;
    answered(reply, what);
    expect(reply['relation'], `${what}: the reply names its relation`).toBe(relation);
    const pane = obj(obj(reply['sides'], `${what}: sides`)['pane'], `${what}: sides.pane`);
    return {
      relation, result: str(reply['result'], `${what}: result`), reason: typeof reply['reason'] === 'string' ? reply['reason'] : '',
      first: isObject(reply['first']) ? reply['first'] : null, reply, linear: str(pane['linear'], `${what}: sides.pane.linear`),
    };
  });
}
export const linearOf = (out: string, h: Held, f: Fixture): F32Image => readF32(out, h.linear, f.size, `${h.relation}: pane's linear target`);
export function namedColumn(h: Held): number {
  const column = num(obj(h.first ?? undefined, `${h.relation}: first`)['column'], `${h.relation}: first.column`);
  expect(h.reason, `${h.relation}: the reason names the relation`).toContain(h.relation);
  expect(h.reason, `${h.relation}: the reason names column ${column}`).toMatch(new RegExp(`\\bcolumn ${column}\\b`));
  return column;
}

const columnOf = (im: F32Image, x: number): number[] => Array.from({ length: im.height }, (_, y) => at(im, x, y, 0));

const TAIL_SHARES = [0.01, 0.05] as const;
export const TAIL_MOVE = 3;
function tailRow(column: readonly number[], share: number): number {
  const dark = column[0]! <= column[column.length - 1]!;
  const walk = dark ? column : [...column].reverse();
  const lo = Math.min(...walk); const hi = Math.max(...walk);
  const level = lo + share * (hi - lo);
  const i = walk.findIndex((v) => v >= level);
  return dark ? i : column.length - 1 - i;
}
interface TailReading { rows: Record<(typeof TAIL_SHARES)[number], number[]>; moves: { column: number; share: number; rows: number }[] }
export function readTail(im: F32Image): TailReading {
  const columns = Array.from({ length: im.width }, (_, x) => columnOf(im, x));
  const rows = { 0.01: columns.map((c) => tailRow(c, 0.01)), 0.05: columns.map((c) => tailRow(c, 0.05)) };
  const moves: TailReading['moves'] = [];
  for (const share of TAIL_SHARES) for (let x = 1; x < im.width; x++) {
    const by = Math.abs(rows[share][x]! - rows[share][x - 1]!);
    if (by > TAIL_MOVE) moves.push({ column: x, share, rows: by });
  }
  return { rows, moves };
}

export const KEPT_SHARE = 0.9;
interface SpanReading { full: number; spans: number[]; under: number[] }
export function readSpan(im: F32Image): SpanReading {
  const spans = Array.from({ length: im.width }, (_, x) => Math.abs(at(im, x, im.height - 1, 0) - at(im, x, 0, 0)));
  const full = Math.max(...spans);
  return { full, spans, under: spans.flatMap((s, x) => (s < KEPT_SHARE * full ? [x] : [])) };
}

export const STEP16_SHARE = 2 ** -9;
export function rampProblems(im: F32Image): string[] {
  const widths: number[] = [];
  let sharp = -1;
  for (let x = 0; x < im.width; x++) {
    let column = columnOf(im, x);
    if (column[0]! > column[column.length - 1]!) column = column.reverse();
    const lo = Math.min(...column); const hi = Math.max(...column);
    if (sharp < 0) sharp = hi - lo;
    if (hi - lo < sharp / 4) break;
    const crossing = (t: number): number => {
      const level = lo + t * (hi - lo);
      for (let y = 1; y < column.length; y++) if (column[y]! >= level) return y - 1 + (level - column[y - 1]!) / (column[y]! - column[y - 1]!);
      return column.length - 1;
    };
    widths.push(crossing(0.9) - crossing(0.1));
  }
  const problems: string[] = [];
  for (let x = 1; x < widths.length; x++) {
    const a = widths[x - 1]!; const b = widths[x]!;
    if (b < a * (1 - STEP16_SHARE)) problems.push(`column ${x} narrows to ${b} px from ${a} px`);
    if (Math.abs(b - a) > 0.15 * Math.max(a, b)) problems.push(`column ${x} is ${b} px wide, column ${x - 1} ${a} px: more than 15% of the larger apart`);
  }
  return widths.length < 2 ? [`the edge shows in ${widths.length} columns`] : problems;
}
