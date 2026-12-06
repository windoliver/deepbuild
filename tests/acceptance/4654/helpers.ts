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
export type Size = [number, number];
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const BIN = 'deep-gpu';
const SHA = /^[0-9a-f]{64}$/;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireGpu(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer runs on macOS's Metal device; this is ${process.platform}`);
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
    dir = mkdtempSync(join(tmpdir(), 'deep-4654-bin-'));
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4654-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runOne(bin: string, out: string, call: JsonObject): JsonObject {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${BIN} run: ${r.error.message}`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${BIN} run exited 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${BIN} run: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${BIN} run: the answer`);
  expect(answer['ok'], `${BIN} run refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], 'run: replies');
  expect(replies.length, 'run: one reply per call').toBe(1);
  const reply = replies[0]!;
  if (reply['code'] === 'unsupported_platform') inconclusive('view3d reports unsupported_platform');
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
export function writePngAsset(dir: string, w: number, h: number, rgba: Uint8Array): { sha: string; path: string } {
  const png = encodePng(w, h, rgba);
  const sha = sha256(png);
  const path = join(dir, `${sha}.texture.png`);
  writeFileSync(path, png);
  return { sha, path };
}

export interface F32Image { width: number; height: number; at: (x: number, y: number) => [number, number, number, number] }
export function readTexture(out: string, read: JsonValue | undefined, what: string): F32Image {
  const r = obj(read, what);
  const size = r['size'] as number[];
  expect(Array.isArray(size) && size.length === 2, `${what}: size is [w, h], got ${shown(r['size'])}`).toBe(true);
  const hash = r['file'];
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash as string}.f32`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  const [w, h] = [size[0]!, size[1]!];
  expect(file.length, `${what} holds ${w} × ${h} f32 RGBA pixels`).toBe(w * h * 16);
  const o = (x: number, y: number): number => (y * w + x) * 16;
  return { width: w, height: h, at: (x, y) => [file.readFloatLE(o(x, y)), file.readFloatLE(o(x, y) + 4), file.readFloatLE(o(x, y) + 8), file.readFloatLE(o(x, y) + 12)] };
}
export function frameRead(reply: JsonObject, n: number, what: string): JsonObject {
  const f = objs(reply['frames'], `${what}: frames`).find((x) => x['frame'] === n);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return isObject(f!['read']) ? f!['read'] : {};
}

export const PLAIN_LOOK: JsonObject = {
  id: 'look-4654-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4654 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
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

export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4654 acceptance fixture.`, size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}
export const ortho = (width: number, pxPerM: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: width / pxPerM, near: 0.1, far: 100 } });
export const unlit = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], unlit: true } });
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };

export function passItem(id: string, inputs: JsonObject, steps: JsonObject, out: string): JsonObject {
  return {
    kind: 'gpu.pass@1', name: `Operator ${id}`,
    params: {
      origin: 'composed', about: `The #4654 fixture ${id}.`, inputs, steps, outputs: { color: out, blend: 'replace' },
      chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look',
    },
  };
}
export const view3dCall = (doc: string, size: Size, extra: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, size, look: PLAIN_LOOK, frames: 1, capture: [0], ...extra });
