import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import type { V3 } from './reference.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  4: 'AC4 #486.5d0001c4',
  5: 'AC5 #486.c1e9a9b8',
} as const;

export const TIMEOUT = 3_600_000;
const LEASE_WAIT_MINUTES = Number(process.env['DEEP_LEASE_WAIT'] ?? '90');
const BUILD_TIMEOUT = (LEASE_WAIT_MINUTES + 60) * 60_000;

export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
export const objs = (v: JsonValue | undefined, what: string): JsonObject[] => arr(v, what).map((x, i) => obj(x, `${what}[${i}]`));
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value)}`).toBe('string');
  return value as string;
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export const mentions = (value: JsonValue | undefined, needle: string): boolean => (JSON.stringify(value) ?? '').includes(needle);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const PINNED = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
function buildEnv(): NodeJS.ProcessEnv {
  const path = existsSync(PINNED) ? `${PINNED}${delimiter}${process.env['PATH'] ?? ''}` : process.env['PATH'];
  return {
    ...process.env, PATH: path, NO_COLOR: '1', DEEP_LEASE_WAIT: String(LEASE_WAIT_MINUTES),
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  };
}
const GPU_BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
function leasedBuild(): string {
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...GPU_BUILD], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: buildEnv() });
  if (run.error) return `scripts/lease ${GPU_BUILD.join(' ')} could not run: ${run.error.message}`;
  if (run.status !== 0) return `scripts/lease ${GPU_BUILD.join(' ')} exited ${run.status}:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function useGpu(): () => string {
  let dir = ''; let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-486r-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `deep-gpu builds: scripts/lease ${GPU_BUILD.join(' ')}`).toBe(''); return join(dir, exe('deep-gpu')); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-486r-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const GPU_LEASE = join(homedir(), '.cache', 'deepbuild-gpu', 'lease');
const GPU_LEASE_WAIT_MS = 600_000;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
function removeIfThere(path: string): void {
  try { unlinkSync(path); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
}
function gpuLeaseHolder(): number {
  try { return Number(readFileSync(GPU_LEASE, 'utf8').trim()); } catch { return Number.NaN; }
}
function whyTheGpuLeaseIsNotTaken(): string {
  try { mkdirSync(dirname(GPU_LEASE), { recursive: true }); } catch (error) { return `its folder can't be made: ${(error as Error).message}`; }
  for (let tries = 0; tries < 3; tries++) {
    try {
      const fd = openSync(GPU_LEASE, 'wx');
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return '';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return `the file can't be made: ${(error as Error).message}`;
      const by = gpuLeaseHolder();
      if (by === process.pid) return '';
      if (Number.isInteger(by) && by > 0 && alive(by)) return `process ${by} holds it`;
      removeIfThere(GPU_LEASE);
    }
  }
  return 'it could not be taken';
}
export async function underTheGpuLease<T>(draws: () => T): Promise<T> {
  const deadline = Date.now() + GPU_LEASE_WAIT_MS;
  let why = whyTheGpuLeaseIsNotTaken();
  while (why !== '' && Date.now() < deadline) {
    await sleep(2000);
    why = whyTheGpuLeaseIsNotTaken();
  }
  if (why !== '') expect.fail(`BLOCKED: these frames are drawn under the machine's GPU lease (~/.cache/deepbuild-gpu/lease), and after ${GPU_LEASE_WAIT_MS / 60_000} minutes ${why}; nothing was drawn`);
  try {
    return draws();
  } finally {
    if (gpuLeaseHolder() === process.pid) removeIfThere(GPU_LEASE);
  }
}

export type Planted = 'bump_ignores_handedness' | 'coat_normal_bends_base';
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
  const replies = objs(answer['replies'], `${name}: replies`);
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export function answered(reply: JsonObject, what: string): JsonObject {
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
export interface Linear { width: number; height: number; at: (x: number, y: number) => V3 }
function readLinear(out: string, hash: JsonValue | undefined, size: Size, what: string): Linear {
  const file = readNamed(out, hash, 'f32', what);
  expect(file.length, `${what} holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y) => { const o = (y * size[0] + x) * 16; return [file.readFloatLE(o), file.readFloatLE(o + 4), file.readFloatLE(o + 8)]; } };
}
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file: Buffer): { width: number; height: number; rgba: Uint8Array } {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : Number.NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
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
export interface Ids { width: number; height: number; at: (x: number, y: number) => string | null }
function readIds(out: string, frame: JsonObject, what: string): Ids {
  const png = decodePng(readNamed(out, frame['ids'], 'png', `${what}: ids`));
  const picks = new Map(Object.entries(obj(frame['picks'], `${what}: picks`)).map(([k, id]) => [Number(k), str(id, `${what}.picks[${k}]`)]));
  const items: (string | null)[] = new Array(png.width * png.height);
  for (let i = 0; i < items.length; i++) {
    const o = i * 4;
    const pick = (png.rgba[o]! + png.rgba[o + 1]! * 256 + png.rgba[o + 2]! * 65_536 + png.rgba[o + 3]! * 16_777_216) >>> 0;
    items[i] = pick === 0 ? null : picks.get(pick) ?? `unknown:${pick}`;
  }
  return { width: png.width, height: png.height, at: (x, y) => (x < 0 || y < 0 || x >= png.width || y >= png.height ? null : items[Math.floor(y) * png.width + Math.floor(x)]!) };
}
export function within(ids: Ids, id: string, x: number, y: number, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (ids.at(x + dx, y + dy) !== id) return false;
  return true;
}

export interface Frame { linear: Linear; ids: Ids }
export interface Drawing { name: string; doc: JsonObject; size: Size }
export function view3dCall(doc: string, size: Size): JsonObject {
  return { call: 'view3d', doc, look: PLAIN_LOOK, size, frames: 1, capture: [0], targets: ['linear', 'ids'] };
}
export function drawEach(bin: string, out: string, drawings: Drawing[], planted?: Planted): Frame[] {
  const calls = drawings.map((d, i) => view3dCall(writeJson(out, `${i}-${d.name.replace(/[^A-Za-z0-9_-]+/g, '-')}`, d.doc), d.size));
  return runGpu(bin, out, calls, planted).map((reply, i) => {
    const d = drawings[i]!;
    answered(reply, d.name);
    const frames = objs(reply['frames'], `${d.name}: frames`);
    const f = frames.find((x) => x['frame'] === 0);
    expect(f, `${d.name}: frame 0 is in the reply`).toBeDefined();
    return { linear: readLinear(out, f!['linear'], d.size, `${d.name}: linear`), ids: readIds(out, f!, d.name) };
  });
}
export function replyTo(bin: string, out: string, drawing: Drawing, planted?: Planted): JsonObject {
  const call = view3dCall(writeJson(out, drawing.name.replace(/[^A-Za-z0-9_-]+/g, '-'), drawing.doc), drawing.size);
  return runGpu(bin, out, [call], planted)[0]!;
}

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const PLAIN_LOOK: JsonObject = {
  id: 'look-486-redraft-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #486 redraft acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export function sessionDoc(id: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #486 redraft acceptance fixture.`, size, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-486r', title: 'Main', order: 'a0' } }, items: withIds,
  };
}
export const camera = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 30 } });
export const material = (params: JsonObject, op: string): JsonObject => ({ kind: 'material@1', params: { ...params, op } });
export const box = (size: V3, pos: V3, mat: string, mirror?: V3): JsonObject =>
  ({ kind: 'mark.box@1', params: { size }, at: mirror ? { pos, scale: mirror } : { pos }, material: mat });
export const sun = (rot: V3): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: 1, color: [1, 1, 1], shadow: false }, at: { rot } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
export function materialOperator(about: string, steps: JsonObject, outputs: JsonObject): JsonObject {
  return { kind: 'gpu.material@1', params: { origin: 'composed', about, inputs: {}, steps, outputs, cost: { ns_per_px: 50 } } };
}
