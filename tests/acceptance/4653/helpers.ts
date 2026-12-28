import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];
export type Rect = readonly [number, number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const BIN = 'deep-gpu';

export const AC = { 1: 'AC1 #4653.69594a14' } as const;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 2000) ?? 'undefined';
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`deep-gpu draws on macOS's Metal device; this is ${process.platform}`);
}

function cargoBuild(): string {
  const args = ['build', '--locked', '--bin', BIN];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
export function useBin(): () => string {
  let dir = '';
  let bin = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4653-bin-'));
    error = cargoBuild();
    bin = join(dir, BIN);
    if (error === '') copyFileSync(join(REPO, 'target', 'debug', BIN), bin);
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo build --locked --bin ${BIN}`).toBe('');
    return bin;
  };
}
export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4653-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runOne(bin: string, out: string, call: JsonObject): JsonObject {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${BIN} run: ${r.error.message}`);
  expect(timedOut, `${BIN} run finished within its timeout`).toBe(false);
  const stdout = r.stdout ?? '';
  expect(r.status, `${BIN} run exited 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${BIN} run: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${BIN} run: the answer`);
  expect(answer['ok'], `${BIN} run refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], 'run: replies');
  expect(replies.length, 'run: one reply per call').toBe(1);
  return replies[0]!;
}
export function drawnNotRefused(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} draws, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify(value));
  return p;
}

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(w: number, h: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.subarray(y * w * 4, (y + 1) * w * 4)).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
}
export function writeFlatPngAsset(dir: string, size: number, rgb: V3): { sha: string; path: string } {
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) rgba.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  const png = encodePng(size, size, rgba);
  const sha = sha256(png);
  const path = join(dir, `${sha}.texture.png`);
  writeFileSync(path, png);
  return { sha, path };
}

export interface F32Image { at: (x: number, y: number) => [number, number, number, number] }
export function readLinearTarget(out: string, reply: JsonObject, size: Size, what: string): F32Image {
  drawnNotRefused(reply, what);
  const frame = objs(reply['frames'], `${what}: frames`).find((f) => f['frame'] === 0);
  expect(frame, `${what}: frame 0 is in the reply`).toBeDefined();
  const hash = frame!['linear'];
  expect(hash, `${what}: the linear target is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${hash as string}.f32`));
  expect(sha256(file), `${what}: the linear target's file hashes to its name`).toBe(hash);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  const o = (x: number, y: number): number => (y * size[0] + x) * 16;
  return { at: (x, y) => [file.readFloatLE(o(x, y)), file.readFloatLE(o(x, y) + 4), file.readFloatLE(o(x, y) + 8), file.readFloatLE(o(x, y) + 12)] };
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const PLAIN_LOOK: JsonObject = {
  id: 'look-4653-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4653 acceptance look.',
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
};

export const VIEW: Size = [128, 128];
export const FACE: Rect = [32, 32, 96, 96];
const PX_PER_M = 100;

function sceneDoc(id: string, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4653 acceptance fixture.`, size: VIEW, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}
function faceBox(material: string): JsonObject {
  const [x0, y0, x1, y1] = FACE;
  const cx = ((x0 + x1) / 2 - VIEW[0] / 2) / PX_PER_M; const cy = (VIEW[1] / 2 - (y0 + y1) / 2) / PX_PER_M;
  return { kind: 'mark.box@1', params: { size: [(x1 - x0) / PX_PER_M, (y1 - y0) / PX_PER_M, 0.02] }, at: { pos: [cx, cy, 0] }, material };
}
const textureInput = (sha: string): JsonObject => ({ type: 'texture', from: { texture: sha } });
function rgbOf(v: string, to: string): JsonObject {
  return {
    [`${to}_r`]: { op: 'split@1', args: { x: v, pick: 'x' } }, [`${to}_g`]: { op: 'split@1', args: { x: v, pick: 'y' } }, [`${to}_b`]: { op: 'split@1', args: { x: v, pick: 'z' } },
    [to]: { op: 'compose@1', args: { x: `${to}_r`, y: `${to}_g`, z: `${to}_b` } },
  };
}
export type Read = 'sample' | 'sample_grad';
function readStep(read: Read, tex: string): JsonObject {
  return read === 'sample'
    ? { op: 'sample@1', args: { tex, uv: 'uv' } }
    : { op: 'sample_grad@1', args: { tex, uv: 'uv', dx: 'g0', dy: 'g0' } };
}
function imageOperator(id: string, shas: string[], read: Read): JsonObject {
  const inputs: JsonObject = {};
  const steps: JsonObject = { uv: { op: 'uv0@1', args: {} }, g0: { op: 'const@1', args: { value: [0, 0], type: 'vec2' } } };
  shas.forEach((sha, k) => {
    inputs[`img${k}`] = textureInput(sha);
    steps[`s${k}`] = readStep(read, `img${k}`);
    Object.assign(steps, rgbOf(`s${k}`, `c${k}`));
  });
  if (shas.length === 2) steps['sum'] = { op: 'add@1', args: { a: 'c0', b: 'c1' } };
  return {
    kind: 'gpu.material@1', name: `Operator ${id}`,
    params: { kind: 'material', origin: 'composed', about: `The #4653 fixture ${id}.`, inputs, steps, outputs: { base_color: shas.length === 2 ? 'sum' : 'c0' }, cost: { ns_per_px: 50 } },
  };
}
export function imageFaceDoc(id: string, shas: string[], read: Read): JsonObject {
  return sceneDoc(id, {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: VIEW[0] / PX_PER_M, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    imageop: imageOperator('imageop', shas, read),
    facem: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true, op: 'imageop' } },
    face: faceBox('facem'),
  });
}
export function view3dCall(doc: string, assets: Record<string, string>): JsonObject {
  return { call: 'view3d', look: PLAIN_LOOK, frames: 1, capture: [0], doc, size: VIEW, targets: ['linear'], assets };
}

export function faceMismatches(img: F32Image, want: V3, margin: number, tolerance: number): string[] {
  const off: string[] = [];
  for (let y = FACE[1] + margin; y < FACE[3] - margin; y++) {
    for (let x = FACE[0] + margin; x < FACE[2] - margin; x++) {
      const got = img.at(x, y);
      if ([0, 1, 2].some((c) => Math.abs(got[c]! - want[c]!) > tolerance)) off.push(`(${x}, ${y}) reads (${got.slice(0, 3).map((v) => v.toFixed(4)).join(', ')}), not (${want.join(', ')})`);
    }
  }
  return off;
}
