import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC6 = 'AC6 #486.0887c8cd';

export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is a list, got ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function requireMetal(): void {
  if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}; this is not a pass`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const PINNED = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const GPU_BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
function leasedGpuBuild(): string {
  const path = existsSync(PINNED) ? `${process.env['PATH'] ?? ''}${delimiter}${PINNED}` : process.env['PATH'];
  const env = { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...GPU_BUILD], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `scripts/lease ${GPU_BUILD.join(' ')} could not run: ${run.error.message}`;
  if (run.status !== 0) return `scripts/lease ${GPU_BUILD.join(' ')} exited ${run.status}:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function useGpu(): () => string {
  let dir = ''; let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-486-264d-bin-'));
    error = leasedGpuBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `deep-gpu builds: scripts/lease ${GPU_BUILD.join(' ')}`).toBe(''); return join(dir, exe('deep-gpu')); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-486-264d-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export interface RunOn { lane: 'metal' | 'noop'; planted?: 'warms_in_use_at_t0' }
export function runGpu(bin: string, out: string, calls: JsonObject[], on: RunOn): JsonObject[] {
  const args = ['run', ...(on.lane === 'noop' ? ['--backend', 'noop'] : []), ...(on.planted ? ['--planted', on.planted] : [])];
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
  for (const [i, r] of replies.entries()) expect(r['code'], `${name}: call ${i} was answered, not refused: ${shown(r)}`).toBeUndefined();
  return replies;
}

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const PLAIN_LOOK: JsonObject = {
  id: 'look-486-264d', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #486 redraft acceptance look.',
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

const WRITER = 'agent:sess-486-264d';
export function sessionDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const named: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { named[key] = { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #486 redraft acceptance fixture.`, size, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: WRITER, title: 'Main', order: 'a0' } }, ...extra, items: named,
  };
}
export function payload(doc: JsonObject): JsonObject {
  const out = JSON.parse(JSON.stringify(doc)) as JsonObject;
  delete out['id'];
  delete out['layers'];
  for (const item of Object.values(obj(out['items'], 'items'))) delete (item as JsonObject)['layer'];
  return out;
}
export const ortho = (width: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 5], target: [0, 0, 0], view_width: width, near: 0.1, far: 20 } });
export const FURNACE_SKY: JsonObject = {
  kind: 'sky@1', params: { top: [1, 1, 1, 1], low: [1, 1, 1, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 1 } },
};
export const sun = (illuminance: number, rot: V3): JsonObject => ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: false }, at: { rot } });
export const material = (params: JsonObject, op?: string): JsonObject => ({ kind: 'material@1', params: op ? { ...params, op } : params });
export const plate = (side: number, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size: [side, side, 0.01] }, at: { pos: [0, 0, -0.005] }, material: mat });
export const ball = (radius: number, pos: V3, mat: string): JsonObject => ({ kind: 'ball@1', params: { radius, segments: 128 }, at: { pos }, material: mat });

export const OP_NS_PER_PX = 0.05;
export function materialOp(about: string, steps: JsonObject, outputs: JsonObject): JsonObject {
  return { kind: 'gpu.material@1', params: { origin: 'composed', about, inputs: {}, steps, outputs, cost: { ns_per_px: OP_NS_PER_PX } } };
}
export const constant = (value: number | number[]): JsonObject =>
  ({ op: 'const@1', args: { value, type: typeof value === 'number' ? 'f32' : `vec${value.length}` } });

export interface Created { items: string[]; feature_set: string; target: string }
export interface ViewRow { frame: number; session: string; drawn: boolean; created: Created[] }
export interface Live { views: ViewRow[]; sessions: JsonObject[] }
export function liveCall(frames: number, session: string, doc: string, size: Size, events: JsonObject[]): JsonObject {
  return { call: 'live', look: PLAIN_LOOK, fps: 30, frames, sessions: [{ session, doc, size, writer: WRITER }], events };
}
export const inputAt = (frame: number, session: string, control: string, value: JsonValue): JsonObject => ({ frame, input: { session, control, value } });
export const showToggle = (part: string): JsonObject => ({ kind: 'toggle', class: 'document', label: `Show ${part}`, role: 'switch', binds: [`items/${part}/visible`], default: false });
export function liveOf(reply: JsonObject, what: string): Live {
  const views: ViewRow[] = [];
  for (const [i, f] of objs(reply['frames'], `${what}: frames`).entries()) {
    for (const [j, v] of objs(f['views'], `${what}: frames[${i}].views`).entries()) {
      views.push({
        frame: f['frame'] as number, session: String(v['session']), drawn: v['drawn'] === true,
        created: objs(v['created'], `${what}: frames[${i}].views[${j}].created`).map((c) => ({
          items: (Array.isArray(c['items']) ? c['items'] : []).map((x) => String(x)), feature_set: String(c['feature_set']), target: String(c['target']),
        })),
      });
    }
  }
  return { views, sessions: objs(reply['sessions'], `${what}: sessions`) };
}
export const madeFor = (c: Created, part: string): boolean => c.items.some((item) => item.split('#')[0] === part);
export const createdRow = (frame: number, c: Created): string => `frame ${frame} created a pipeline for ${c.items.join(', ')}, feature set ${c.feature_set}, into ${c.target}`;

export interface Drawn { name: string; size: Size; linear: (x: number, y: number) => V3; part: (x: number, y: number) => string | null }
function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${hash as string}.${ext}`));
  expect(createHash('sha256').update(file).digest('hex'), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodeRgbaPng(file: Buffer): { width: number; height: number; rgba: Uint8Array } {
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`the ID PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 4; k++) rgba[(y * width + x) * 4 + k] = k < channels ? line[x * channels + k]! : 255;
    previous = line;
  }
  return { width, height, rgba };
}
export function draw(bin: string, out: string, docs: { name: string; doc: JsonObject }[]): Drawn[] {
  const calls = docs.map((d) => ({ call: 'view3d', frames: 1, capture: [0], doc: writeJson(out, d.name, d.doc), look: PLAIN_LOOK, size: d.doc['size'] as Size, targets: ['linear', 'ids'] }));
  return runGpu(bin, out, calls, { lane: 'metal' }).map((reply, i) => {
    const { name, doc } = docs[i]!;
    const size = doc['size'] as Size;
    const frame = objs(reply['frames'], `${name}: frames`).find((f) => f['frame'] === 0);
    expect(frame, `${name}: frame 0 is in the reply`).toBeDefined();
    const linear = readNamed(out, frame!['linear'], 'f32', `${name}: linear`);
    expect(linear.length, `${name}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
    const ids = decodeRgbaPng(readNamed(out, frame!['ids'], 'png', `${name}: ids`));
    const picks = new Map(Object.entries(obj(frame!['picks'], `${name}: picks`)).map(([k, id]) => [Number(k), String(id)]));
    const part = (x: number, y: number): string | null => {
      if (x < 0 || y < 0 || x >= ids.width || y >= ids.height) return null;
      const o = (y * ids.width + x) * 4;
      const pick = (ids.rgba[o]! + ids.rgba[o + 1]! * 256 + ids.rgba[o + 2]! * 65_536 + ids.rgba[o + 3]! * 16_777_216) >>> 0;
      return pick === 0 ? null : picks.get(pick) ?? `unknown:${pick}`;
    };
    return { name, size, part, linear: (x: number, y: number): V3 => { const o = (y * size[0] + x) * 16; return [linear.readFloatLE(o), linear.readFloatLE(o + 4), linear.readFloatLE(o + 8)]; } };
  });
}
export const luminance = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export function inside(d: Drawn, part: string, x: number, y: number, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (d.part(x + dx, y + dy) !== part) return false;
  return true;
}
