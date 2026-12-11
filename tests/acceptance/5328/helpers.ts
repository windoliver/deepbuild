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

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
export const TIMEOUT = 3_600_000;
export const AC = { draws: '#5328.9036921a', ownTest: '#5328.dd69aeaa' } as const;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws on macOS's Metal device; this is ${process.platform}`);
}

export function cargo(args: string[]): { status: number | null; stdout: string; stderr: string; error?: Error } {
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ...(r.error ? { error: r.error } : {}) };
}
const quiet = (stderr: string): string => stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Running|Doc-tests/.test(l)).join('\n').slice(-4000);

const BUILD = ['build', '--locked', '--bin', 'deep-gpu'];
export function useDeepGpu(): () => string {
  let dir = '';
  let made = { path: '', error: 'the build did not run' };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5328-bin-'));
    const r = cargo(BUILD);
    if (r.error) { made = { path: '', error: `cargo could not run: ${r.error.message}` }; return; }
    if (r.status !== 0) { made = { path: '', error: `cargo ${BUILD.join(' ')} failed:\n${quiet(r.stderr)}` }; return; }
    const path = join(dir, 'deep-gpu');
    copyFileSync(join(TARGET, 'debug', 'deep-gpu'), path);
    made = { path, error: '' };
  }, 2 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(made.error, `deep-gpu builds: cargo ${BUILD.join(' ')}`).toBe('');
    return made.path;
  };
}
export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5328-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail('deep-gpu run did not finish within 1,800 s');
  if (r.error) throw Error(`deep-gpu run: ${r.error.message}`);
  expect(r.status, `deep-gpu run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-gpu run: one output line').toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-gpu run: the answer');
  expect(answer['ok'], `deep-gpu run accepted the scenario: ${brief(answer, 3000)}`).toBe(true);
  const replies = arr(answer['replies'], 'deep-gpu run: replies').map((x, i) => obj(x, `deep-gpu run: replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  for (const reply of replies) if (reply['code'] === 'unsupported_platform') inconclusive('deep-gpu answered unsupported_platform');
  return replies;
}
export function writeFile(dir: string, name: string, bytes: Buffer | string): string {
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return path;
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
export function grey16Png(cols: number, rows: number, sample: (col: number, row: number) => number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cols, 0); ihdr.writeUInt32BE(rows, 4); ihdr[8] = 16; ihdr[9] = 0;
  const raw = Buffer.alloc((cols * 2 + 1) * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) raw.writeUInt16BE(sample(c, r), r * (cols * 2 + 1) + 1 + c * 2);
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export interface Picture { width: number; height: number; red: (x: number, y: number) => number }
export function readFrame(out: string, hash: JsonValue | undefined, what: string): Picture {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.png`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  expect(file.subarray(0, 8).equals(SIG), `${what} is a PNG`).toBe(true);
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  expect(depth === 8 && (color === 2 || color === 6) && interlace === 0, `${what}: an 8-bit RGB or RGBA PNG, not interlaced (depth ${depth}, color ${color}, interlace ${interlace})`).toBe(true);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const red = new Uint8Array(width * height);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      line[i] = (line[i]! + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0)) & 255;
    }
    for (let x = 0; x < width; x++) red[y * width + x] = line[x * channels]!;
    previous = line;
  }
  return { width, height, red: (x, y) => red[y * width + x]! };
}

export const SIZE: [number, number] = [320, 240];
const VIEW_WIDTH = 40;
const PX_PER_M = SIZE[0] / VIEW_WIDTH;
const TARGET_Y = 4;
const HALF = 16;
const RANGE: [number, number] = [1, 7];
export const STRIP_HEIGHTS = [5, 1, 7, 3] as const;
const STRIP_PROBE_X = [-12.5, -4.5, 3.5, 12] as const;
export const TOLERANCE_M = 0.4;
const COLS = 2 * HALF + 1;
const stripOf = (col: number): number => Math.min(3, Math.floor(col / 8));
const code = (h: number): number => Math.round(((h - RANGE[0]) / (RANGE[1] - RANGE[0])) * 65_535);

export function stripsHeightmap(): Buffer {
  return grey16Png(COLS, COLS, (col) => code(STRIP_HEIGHTS[stripOf(col)]!));
}
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #5328 acceptance tests.' };

export interface Plate { height: JsonValue; assets?: JsonObject }
export const heightmapPlate = (sha: string): Plate =>
  ({ height: { heightmap: { sha256: sha, range: [...RANGE] } }, assets: { heightmap: { sha256: sha, license: LICENSE } } });
export const flatPlate = (h: number): Plate => ({ height: h });

function items(plate: Plate, layer: string | null): JsonObject {
  const list: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, TARGET_Y + 50, 50], target: [0, TARGET_Y, 0], view_width: VIEW_WIDTH, near: 1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    white: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true } },
    ground: { kind: 'plate@1', params: { terrain: { height: plate.height, size: [2 * HALF, 2 * HALF], spacing: 1 } }, material: 'white' },
  };
  const out: JsonObject = {};
  Object.entries(list).forEach(([id, item], k) => { out[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...(layer ? { layer } : {}), ...item }; });
  return out;
}
function envelope(title: string, plate: Plate): JsonObject {
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #5328 acceptance fixture.`, size: [...SIZE], camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, ...(plate.assets ? { assets: plate.assets } : {}),
  };
}
export const sessionDoc = (id: string, plate: Plate): JsonObject =>
  ({ ...envelope(id, plate), id, layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items: items(plate, 'main') });
export const payload = (title: string, plate: Plate): JsonObject => ({ ...envelope(title, plate), items: items(plate, null) });

const LOOK: JsonObject = {
  id: 'look-5328', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #5328 acceptance look.',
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
export const view3dCall = (doc: string, assets: Record<string, string>): JsonObject =>
  ({ call: 'view3d', doc, size: [...SIZE], look: LOOK, frames: 1, capture: [0], targets: ['final'], assets });
export const SESSION = 's-heightmap';
export const LIVE_FRAMES = 3;
export const liveCall = (doc: string, assets: Record<string, string>): JsonObject => ({
  call: 'live', look: LOOK, fps: 60, frames: LIVE_FRAMES, capture: Array.from({ length: LIVE_FRAMES }, (_, k) => k + 1),
  sessions: [{ session: SESSION, writer: 'agent:alpha', doc, size: [...SIZE] }], assets,
});

const HEIGHT_PATH = 'params/terrain/height';
const namesHeight = (v: JsonValue | undefined): boolean => JSON.stringify(v ?? null).includes(HEIGHT_PATH);
export function heightRefusals(reply: JsonObject): string[] {
  const own = reply['code'] !== undefined ? [`the call is refused with ${String(reply['code'])}: ${brief(reply, 800)}`] : [];
  const issues = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(namesHeight).map((i) => `an issue names ${HEIGHT_PATH}: ${brief(i, 600)}`);
  return [...own, ...issues];
}
export function view3dFrame(out: string, reply: JsonObject, what: string): Picture {
  const frames = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  const f = frames.find((x) => x['frame'] === 0);
  expect(f, `${what}: frame 0 is in the reply`).toBeDefined();
  return readFrame(out, f!['final'], `${what}: frame 0's final picture`);
}
export function liveRefusals(reply: JsonObject): string[] {
  if (reply['code'] !== undefined) return [`the live call is refused with ${String(reply['code'])}: ${brief(reply, 800)}`];
  const rows = (Array.isArray(reply['sessions']) ? reply['sessions'] : []).filter(isObject).filter((s) => s['session'] === SESSION);
  if (rows.length !== 1) return [`the live reply has no one row for ${SESSION}: ${brief(reply['sessions'] ?? null, 800)}`];
  const row = rows[0]!;
  const revisions = (Array.isArray(row['revisions']) ? row['revisions'] : []).filter(isObject);
  const issues = [row['issues'], ...revisions.map((r) => r['issues'])].flatMap((l) => (Array.isArray(l) ? l : [])).filter(namesHeight);
  return [
    ...(row['state'] === 'live' ? [] : [`${SESSION} is ${String(row['state'])}, not live`]),
    ...issues.map((i) => `an issue of ${SESSION} names ${HEIGHT_PATH}: ${brief(i, 600)}`),
  ];
}
export function lastLiveFrame(out: string, reply: JsonObject): Picture | string {
  const frames = (Array.isArray(reply['frames']) ? reply['frames'] : []).filter(isObject);
  const views = frames.flatMap((f) => (Array.isArray(f['views']) ? f['views'] : []).filter(isObject).filter((v) => v['session'] === SESSION && v['drawn'] === true && typeof v['final'] === 'string'));
  if (views.length === 0) return `no captured frame of ${SESSION} was drawn: ${brief(reply['frames'] ?? null, 1200)}`;
  return readFrame(out, views[views.length - 1]!['final'], `${SESSION}'s last drawn frame`);
}

export interface StripReading { strip: number; x: number; expected: number; read: number | null }
export function readStrips(picture: Picture, expected: readonly number[]): StripReading[] {
  expect([picture.width, picture.height], 'the picture is the call’s size').toEqual(SIZE);
  return STRIP_PROBE_X.map((x, strip) => {
    const px = Math.floor((x + VIEW_WIDTH / 2) * PX_PER_M);
    let top = -1;
    for (let y = 0; y < SIZE[1] && top < 0; y++) if (picture.red(px, y) >= 128) top = y;
    const read = top < 0 ? null : Math.SQRT2 * ((SIZE[1] / 2 - top) / PX_PER_M) + TARGET_Y - HALF;
    return { strip, x, expected: expected[strip]!, read };
  });
}
export function stripFailures(readings: StripReading[]): string[] {
  return readings
    .filter((r) => r.read === null || Math.abs(r.read - r.expected) > TOLERANCE_M)
    .map((r) => `strip ${r.strip} at x = ${r.x} m ${r.read === null ? 'shows no plate' : `stands at ${r.read.toFixed(3)} m`}, not its heightmap height ${r.expected} m ± ${TOLERANCE_M}`);
}
