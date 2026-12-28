import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { decodePng, encodeApng, type Image } from '../467/helpers.ts';

export { decodePng, encodeApng, type Image };
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #264.af2e8156',
  2: 'AC2 #264.3242d290',
  3: 'AC3 #264.2b4a86fd',
  4: 'AC4 #264.4ef4dc3a',
  5: 'AC5 #264.c0aeea90',
  6: 'AC6 #264.1f65aebc',
  7: 'AC7 #264.9bab2e59',
  8: 'AC8 #264.13a83d31',
} as const;
export const criterion = (n: keyof typeof AC): string => AC[n].split(' ')[1]!;

export type Planted = 'array_keeps_previous_step' | 'array_skips_changed_ranges';

export function inconclusive(why: string): never {
  return expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
}
export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws on macOS's Metal device; this is ${process.platform}`);
}

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v)}`).toBe(true);
  return v as number;
}
export const listOf = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
export const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;
export const numberText = (n: number): RegExp => new RegExp(`(^|[^0-9,])${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',?')}([^0-9,]|$)`);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp[], what: string): void {
  expect(failures.length, `${what}: the criterion's judge fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.every((n) => n.test(f))), `${what}: a failure names ${named.join(' and ')}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}

const cargoEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  ...process.env,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  ...extra,
});
function cargo(args: string[], cwd: string, extra: NodeJS.ProcessEnv = {}): string {
  const r = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: cargoEnv(extra) });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|^warning/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useGpu(): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-264-bin-'));
    error = cargo(['build', '--locked', '--bin', 'deep-gpu'], REPO);
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 2 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'deep-gpu builds: cargo build --locked --bin deep-gpu').toBe('');
    return join(dir, 'deep-gpu');
  };
}

const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-264-wat');
let assemblerBin = '';
function assembler(): string {
  if (assemblerBin) return assemblerBin;
  const error = cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, { CARGO_TARGET_DIR: WAT_TARGET });
  if (error) blocked(`#544's assembler (tests/acceptance/544/wat) didn't build: ${error}`);
  assemblerBin = join(WAT_TARGET, 'debug', 'acceptance-544-wat');
  return assemblerBin;
}
export interface Program { name: string; bytes: Buffer; sha: string }
const assembled = new Map<string, Program>();
export function assemble(name: string, text: string): Program {
  const known = assembled.get(text);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'deep-264-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const r = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (r.status !== 0) throw Error(`the assembler refused ${name}: ${(r.stderr ?? '').slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    const p = { name, bytes, sha: sha256(bytes) };
    assembled.set(text, p);
    return p;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-264-')); made.push(d); return d; };
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export interface Asset { sha: string; path: string }
export function writeAsset(dir: string, bytes: Uint8Array, ext: string): Asset {
  const sha = sha256(bytes);
  const path = join(dir, `${sha}.${ext}`);
  if (!existsSync(path)) writeFileSync(path, bytes);
  return { sha, path };
}
export const assetsOf = (list: Asset[]): JsonObject => Object.fromEntries(list.map((a) => [a.sha, a.path]));

function pngChunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
export function encodeRgba(width: number, height: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw, { level: 1 })), pngChunk('IEND', new Uint8Array(0))]);
}
export const pixelOf = (im: Image, x: number, y: number): [number, number, number] => {
  const o = (Math.floor(y) * im.width + Math.floor(x)) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
};

export function runGpu(bin: string, out: string, calls: JsonObject[], what: string, planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const tag = `${what}: deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${tag} did not finish within its timeout`);
  if (r.error) throw r.error;
  const stdout = r.stdout ?? '';
  expect(r.status, `${tag} exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${tag}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${tag}: the answer`);
  expect(answer['ok'], `${tag} answers the scenario ok: ${show(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${tag}: replies`).map((x, i) => obj(x, `${tag}: replies[${i}]`));
  expect(replies.length, `${tag}: one reply per call`).toBe(calls.length);
  return replies;
}
export function unlessPlatformMissing(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') inconclusive(`${what}: deep-gpu reports ${String(reply['code'])}`);
  return reply;
}
export function answered(reply: JsonObject | undefined, what: string): JsonObject {
  expect(reply, `${what}: a reply`).toBeDefined();
  unlessPlatformMissing(reply!, what);
  expect(reply!['code'], `${what} is answered, not refused: ${show(reply, 2500)}`).toBeUndefined();
  return reply!;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-264-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #264 acceptance look.',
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

export const WRITER = 'agent:sess-264';
export const SEED = 264;
export type Size = [number, number];
export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #264 acceptance fixture.`, size, seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, budget: { class: 'showpiece' },
    requires: { modules: { scene3d: '^1', effects: '^1', ...(Object.values(items).some((i) => i['kind'] === 'logic@1') ? { logic: '^1' } : {}) } },
    layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export function payload(doc: JsonObject): JsonObject {
  const out = clone(doc);
  delete out['id'];
  delete out['layers'];
  for (const item of Object.values(obj(out['items'], 'items'))) delete (item as JsonObject)['layer'];
  return out;
}
export const PX_PER_M = 100;
export const ortho = (size: Size): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: size[0] / PX_PER_M, near: 0.1, far: 100 } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const screenPlane = (size: Size, material: string, z = 0): JsonObject =>
  ({ kind: 'mark.box@1', params: { size: [size[0] / PX_PER_M + 2, size[1] / PX_PER_M + 2, 0.01] }, at: { pos: [0, 0, z] }, material });
export const unlitWith = (op: string): JsonObject => ({ kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true, op } });
export function asItem(op: JsonObject): JsonObject {
  const params = clone(op);
  delete params['id'];
  delete params['kind'];
  return { kind: `gpu.${op['kind'] as string}@1`, name: `Operator ${op['id'] as string}`, params };
}
export const materialOp = (id: string, inputs: JsonObject, steps: JsonObject, extra: JsonObject = {}): JsonObject =>
  ({ id, kind: 'material', origin: 'composed', about: `The #264 fixture ${id}.`, inputs, steps, outputs: { base_color: 'base' }, cost: { ns_per_px: 1 }, ...extra });
export const arrayInput = (as: string, source: string, count: number, dflt: JsonValue): JsonObject =>
  ({ type: as, from: { array: { source, as, count } }, default: dflt });
export const textureInput = (sha: string): JsonObject => ({ type: 'texture', from: { texture: sha } });
export const layersInput = (shas: string[]): JsonObject => ({ type: 'texture', from: { texture: { layers: shas } } });
export const grey = (v: string): JsonObject => ({ base: { op: 'compose@1', args: { x: v, y: v, z: v } } });
export function rgbOf(v: string, to: string): JsonObject {
  return {
    [`${to}_r`]: { op: 'split@1', args: { x: v, pick: 'x' } }, [`${to}_g`]: { op: 'split@1', args: { x: v, pick: 'y' } }, [`${to}_b`]: { op: 'split@1', args: { x: v, pick: 'z' } },
    [to]: { op: 'compose@1', args: { x: `${to}_r`, y: `${to}_g`, z: `${to}_b` } },
  };
}

export interface View3d {
  doc: string; size: Size; frames?: number; from?: number; seeks?: { after: number; to: number }[];
  capture?: 'every' | number[]; targets?: string[]; counts?: boolean; assets?: JsonObject; look?: JsonObject;
}
export const view3dCall = (v: View3d): JsonObject => ({ call: 'view3d', look: LOOK, fps: 60, frames: 1, capture: [0], targets: ['final'], ...(v as unknown as JsonObject) });
export interface Frame { frame: number; raw: JsonObject; hash: string | null; final: string | null; issues: JsonObject[]; uploads: JsonObject | null }
export function framesOf(reply: JsonObject, what: string): Frame[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((v, i) => {
    const f = obj(v, `${what}: frames[${i}]`);
    const counts = isObject(f['counts']) ? f['counts'] : {};
    const uploads = isObject(f['array_uploads']) ? f['array_uploads'] : isObject(counts['array_uploads']) ? counts['array_uploads'] : null;
    return {
      frame: num(f['frame'], `${what}: frames[${i}].frame`), raw: f,
      hash: typeof f['pixel_hash'] === 'string' ? f['pixel_hash'] : null, final: typeof f['final'] === 'string' ? f['final'] : null,
      issues: listOf(f['issues']), uploads,
    };
  });
}
export function frameAt(frames: Frame[], n: number, what: string): Frame {
  const f = frames.find((x) => x.frame === n);
  expect(f, `${what}: frame ${n} is in the reply (frames ${frames.map((x) => x.frame).slice(0, 40).join(', ')})`).toBeDefined();
  return f!;
}
export function finalOf(out: string, f: Frame, what: string): Image {
  expect(f.final, `${what}: frame ${f.frame}'s final target is written, named by its SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${f.final!}.png`));
  expect(sha256(file), `${what}: frame ${f.frame}'s final PNG hashes to its name`).toBe(f.final);
  return decodePng(file);
}
export interface Refusal { code: string; reason: string; raw: JsonObject }
export function refusalOf(reply: JsonObject, what: string): Refusal {
  unlessPlatformMissing(reply, what);
  expect(typeof reply['code'], `${what} is refused before any frame, {code, reason}: ${show(reply, 1200)}`).toBe('string');
  return { code: reply['code'] as string, reason: typeof reply['reason'] === 'string' ? reply['reason'] : show(reply), raw: reply };
}

export const checkCall = (operator: JsonObject, extra: JsonObject = {}): JsonObject => ({ call: 'check_operator', operator, ...extra });
export interface Checked { outcome: string; issues: JsonObject[]; fetches: number | null; limits: JsonObject | null; raw: JsonObject }
export function checkedOf(reply: JsonObject | undefined, what: string): Checked {
  const r = answered(reply, what);
  return {
    outcome: String(r['outcome']), issues: listOf(r['issues']), fetches: typeof r['fetches'] === 'number' ? r['fetches'] : null,
    limits: isObject(r['limits']) ? r['limits'] : null, raw: r,
  };
}
export const errorsOf = (c: Checked, code: string): JsonObject[] => c.issues.filter((i) => (i['severity'] === undefined || i['severity'] === 'error') && i['code'] === code);
export function limitsOf(c: Checked, what: string): JsonObject {
  expect(c.limits, `${what}: the reply gives limits {steps, inlined_steps, fetches, textures}: ${show(c.raw, 1200)}`).not.toBeNull();
  return c.limits!;
}

export function packDir(root: string, name: string, functions: JsonObject): JsonObject {
  const dir = join(root, `${name}-1.0.0`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'pack.json'), JSON.stringify({
    name, version: '1.0.0', license: 'Apache-2.0', description: `${name}@1: step functions of the #264 acceptance tests.`,
    requires: { core: '>=0.0.0', modules: { effects: '>=0.0.0' } }, functions,
  }, null, 2));
  return { id: `deepbuild/${name}`, dir };
}

export interface Bench {
  fingerprint: () => JsonObject;
  judgeLimit: (o: unknown) => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  validateBudgets: (current: unknown, base: unknown) => unknown;
}
export const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

export function evidenceDir(): string {
  const dir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-264-evidence');
  mkdirSync(dir, { recursive: true });
  return dir;
}
