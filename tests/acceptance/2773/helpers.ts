import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #2773.e8b11fe3',
  2: 'AC2 #2773.ce279914',
  3: 'AC3 #2773.844e8e58',
  4: 'AC4 #2773.8d590aac',
  5: 'AC5 #2773.d8a048b8',
  6: 'AC6 #2773.56827645',
  7: 'AC7 #2773.222bb653',
  8: 'AC8 #2773.6f260d13',
  9: 'AC9 #2773.df6214ea',
  10: 'AC10 #2773.69c687be',
} as const;
export type Planted =
  | 'final_reads_level_0' | 'footprint_restarts_at_mirror' | 'final_derivatives_zero' | 'final_view_from_camera'
  | 'final_drops_shadow_filter' | 'footprint_from_neighbor_pixel';
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown, max = 600): string => { const s = JSON.stringify(v) ?? String(v); return s.length > max ? `${s.slice(0, max)}…` : s; };
export const fmt = (x: number): string => String(Number(x.toPrecision(5)));
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${tilde(shown(v))}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${tilde(shown(v))}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${tilde(shown(v))}`).toBe('string');
  return v as string;
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${tilde(shown(v))}`).toBe(true);
  return v as number;
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
export function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
export function leasedBuild(tree: string, target: string, release: boolean): string {
  const args = ['cargo', 'build', '--locked', ...(release ? ['--release'] : []), '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: tree, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (r.status === 0) return '';
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
export function useGpu(o: { release?: boolean } = {}): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-2773-bin-'));
    error = leasedBuild(REPO, TARGET, o.release === true);
    if (error === '') copyFileSync(join(TARGET, o.release ? 'release' : 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device; this is ${process.platform}`);
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2773-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export const filesIn = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String);

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' }), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT / 2, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export function runTraced(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const [adapter, ...rest] = runGpu(bin, out, [{ call: 'adapter' }, ...calls], planted);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so nothing can be traced here`);
  return rest;
}

export interface Drawn { doc: string; size: Size; assets: Record<string, string> }
export interface PathFields { samples: number; denoise?: 'none' | 'oidn'; bounces?: number; roulette_after?: number; batch?: number }
export interface Span { fps?: number; from?: number; frames?: number }
const WIDE_MATCH = { iou: 0, exposure: 100 };
export function realtimeCall(drawn: Drawn, o: Span = {}): JsonObject {
  return {
    call: 'view3d', class: 'export', doc: drawn.doc, look: look(), size: drawn.size, fps: o.fps ?? 30, from: o.from ?? 0, frames: o.frames ?? 1,
    capture: 'every', targets: ['final', 'linear', 'ids'], receipt: true, assets: { ...drawn.assets },
  };
}
export function finalCall(drawn: Drawn, path: PathFields, o: Span & { match?: { iou: number; exposure: number } } = {}): JsonObject {
  return { ...realtimeCall(drawn, o), export: { frames: 'path_traced', path: { denoise: 'none', ...path }, match: { ...(o.match ?? WIDE_MATCH) } } };
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  expect(reply['code'], `${what} was rendered, not refused, failed or blocked: ${tilde(shown(reply, 1500))}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function onlyFrame(reply: JsonObject, what: string): JsonObject {
  const frames = framesOf(reply, what);
  expect(frames.length, `${what}: one frame`).toBe(1);
  return frames[0]!;
}
export function frameHashes(reply: JsonObject, what: string): string[] {
  framesOf(reply, what);
  const final = obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
  return arr(final['frame_hashes'], `${what}: final.frame_hashes`).map((h, i) => str(h, `${what}: final.frame_hashes[${i}]`));
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Picture { width: number; height: number; at: (x: number, y: number, c: number) => number }
export function linearOf(out: string, reply: JsonObject, size: Size, what: string): Picture {
  const file = readNamed(out, onlyFrame(reply, what)['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y, c) => file.readFloatLE((y * size[0] + x) * 16 + c * 4) };
}
export const finalPng = (out: string, reply: JsonObject, what: string): Buffer => readNamed(out, onlyFrame(reply, what)['final'], 'png', `${what}: the final target`);

function decodePng(png: Buffer): { width: number; height: number; rgba: Uint8Array } {
  let pos = 8; let width = 0; let height = 0; const idat: Buffer[] = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos); const type = png.subarray(pos + 4, pos + 8).toString('latin1'); const body = png.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); expect([body[8], body[9], body[12]], 'an 8-bit RGBA PNG without interlace').toEqual([8, 6, 0]); }
    if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)); const stride = width * 4; const rgba = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? rgba[y * stride + i - 4]! : 0; const b = y > 0 ? rgba[(y - 1) * stride + i]! : 0; const c = i >= 4 && y > 0 ? rgba[(y - 1) * stride + i - 4]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      rgba[y * stride + i] = (raw[y * (stride + 1) + 1 + i]! + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]!) & 255;
    }
  }
  return { width, height, rgba };
}
export type Ids = (x: number, y: number) => string | null;
export function idsOf(out: string, reply: JsonObject, what: string): Ids {
  const frame = onlyFrame(reply, what);
  const image = decodePng(readNamed(out, frame['ids'], 'png', `${what}: the object-ID pass`));
  const picks = obj(frame['picks'], `${what}: picks`);
  return (x, y) => {
    const o = (y * image.width + x) * 4;
    const pick = (image.rgba[o]! + image.rgba[o + 1]! * 256 + image.rgba[o + 2]! * 65_536 + image.rgba[o + 3]! * 16_777_216) >>> 0;
    const id = picks[String(pick)];
    return typeof id === 'string' ? id.split('#')[0]! : null;
  };
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
function look(): JsonObject {
  return {
    id: 'look-2773-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #2773 acceptance look: no tone map, an exposure of scale 1, one sample at a pixel\'s center.',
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

export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; said: string }
export interface Reading { what: string; value: number; limit: number; machine: { status: string; reason?: string }; idleCores: number | null }
export function judgeReading(r: Reading): Judged {
  const said = `${r.what}: ${fmt(r.value)} against at most ${fmt(r.limit)}`;
  if (r.machine.status !== 'PASS') return { status: 'INCONCLUSIVE', said: `${said}, off the reference Mac or its conditions (${r.machine.reason ?? r.machine.status})` };
  if (r.value <= r.limit) return { status: 'PASS', said };
  if (r.idleCores === null || r.idleCores < 1000) return { status: 'INCONCLUSIVE', said: `${said}, over the limit while the machine was loaded (${r.idleCores === null ? 'idle cores unread' : `${r.idleCores / 1000} cores idle`})` };
  return { status: 'FAIL', said };
}
