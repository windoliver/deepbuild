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
export type Rgb = [number, number, number];
export type V3 = [number, number, number];
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC6 = 'AC6 #486.0887c8cd';
export const TIMEOUT = 3_600_000;

export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
const objs = (v: JsonValue | undefined, what: string): JsonObject[] => arr(v, what).map((x, i) => obj(x, `${what}[${i}]`));
function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value)}`).toBe('string');
  return value as string;
}
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;
const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}

function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const PINNED = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const LEASE_WAIT_MINUTES = process.env['DEEP_LEASE_WAIT'] ?? '600';
const GPU_BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
function leasedBuild(): string {
  const path = existsSync(PINNED) ? `${PINNED}${delimiter}${process.env['PATH'] ?? ''}` : process.env['PATH'];
  const env = {
    ...process.env, PATH: path, NO_COLOR: '1', DEEP_LEASE_WAIT: LEASE_WAIT_MINUTES,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  };
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...GPU_BUILD], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `scripts/lease ${GPU_BUILD.join(' ')} could not run: ${run.error.message}`;
  if (run.status !== 0) return `scripts/lease ${GPU_BUILD.join(' ')} exited ${run.status}:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function useGpu(): () => string {
  let dir = ''; let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-486-264c-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `deep-gpu builds: scripts/lease ${GPU_BUILD.join(' ')}`).toBe(''); return join(dir, exe('deep-gpu')); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-486-264c-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type Lane = 'metal' | 'noop';
export type Planted = 'warms_in_use_at_t0';
export function runGpu(bin: string, out: string, calls: JsonObject[], lane: Lane, planted?: Planted): JsonObject[] {
  const args = ['run', ...(lane === 'noop' ? ['--backend', 'noop'] : []), ...(planted ? ['--planted', planted] : [])];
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
function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const PLAIN_LOOK: JsonObject = {
  id: 'look-486-264c-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #486 AC6 redraft acceptance look.',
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

const WRITER = 'agent:sess-486-264c';
function sessionDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #486 AC6 redraft acceptance fixture.`, size, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: WRITER, title: 'Main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export function payload(doc: JsonObject): JsonObject {
  const out = clone(doc);
  delete out['id'];
  delete out['layers'];
  for (const item of Object.values(obj(out['items'], 'items'))) delete (item as JsonObject)['layer'];
  return out;
}
const camera = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far: 50 } });
const ortho = (width: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 5], target: [0, 0, 0], view_width: width, near: 0.1, far: 20 } });
const material = (params: JsonObject, op?: string): JsonObject => ({ kind: 'material@1', params: op ? { ...params, op } : params });
const ball = (radius: number, pos: V3, mat: string): JsonObject => ({ kind: 'ball@1', params: { radius, segments: 128 }, at: { pos }, material: mat });
const plate = (mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size: [1, 1, 0.01] }, at: { pos: [0, 0, -0.005] }, material: mat });
const STUDIO_SKY: JsonObject = {
  kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'studio', intensity: 1 } },
};
const FURNACE_SKY: JsonObject = {
  kind: 'sky@1', params: { top: [1, 1, 1, 1], low: [1, 1, 1, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 1 } },
};

export const OPERATOR_NS_PER_PX = 0.02;
function materialOp(about: string, steps: JsonObject, outputs: JsonObject): JsonObject {
  return { kind: 'gpu.material@1', params: { origin: 'composed', about, inputs: {}, steps, outputs, cost: { ns_per_px: OPERATOR_NS_PER_PX } } };
}
const f32 = (value: number): JsonObject => ({ op: 'const@1', args: { value, type: 'f32' } });
const vec2 = (value: [number, number]): JsonObject => ({ op: 'const@1', args: { value, type: 'vec2' } });
const vec3 = (value: V3): JsonObject => ({ op: 'const@1', args: { value, type: 'vec3' } });

export const LACQUER_SIZE: Size = [320, 320];
const LACQUER: JsonObject = {
  base_color: [0.6, 0.3, 0.2, 1], metallic: 0, roughness: 0.5, coat: 0.5, coat_roughness: 0.1,
  sheen: { weight: 0.5, color: [1, 1, 1, 1], roughness: 0.5 }, specular_color: [0.9, 0.9, 1], anisotropy: { strength: 0.5, rotation: 0 },
  translucency: { kind: 'thin', amount: 0.5 }, transmission: 0.5, subsurface: { weight: 0.5 }, iridescence: { weight: 0.5, thickness: 400 },
  diffuse_roughness: 0.5,
};
const LOBE_OUTPUTS: Record<string, JsonObject> = {
  coat: f32(1), coat_roughness: f32(0.2), coat_normal: vec3([0, 0, 1]), sheen: f32(1), sheen_color: vec3([1, 0.9, 0.8]), sheen_roughness: f32(0.4),
  specular_level: f32(0.5), specular_color: vec3([1, 0.95, 0.9]), anisotropy: vec2([0.5, 30]), translucency: f32(0.5), transmission: f32(0.5),
  subsurface: f32(0.5), iridescence_thickness: f32(300), diffuse_roughness: f32(0.5),
};
export const LACQUER_PART = 'lacquer_plate';
export const SHOW_CONTROL = 'show';
export function lacquerDoc(): JsonObject {
  return sessionDoc('lacquer-live', LACQUER_SIZE, {
    cam: camera([0, -1.1, 0.75], [0, 0, 0], 42), sky: STUDIO_SKY,
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-20, 60, 0] } },
    lacquer_op: materialOp('#486 AC6: every lobe output, each a constant.', LOBE_OUTPUTS, Object.fromEntries(Object.keys(LOBE_OUTPUTS).map((k) => [k, k]))),
    lacquer: material(LACQUER, 'lacquer_op'),
    [LACQUER_PART]: plate('lacquer'),
  }, { controls: { [SHOW_CONTROL]: { kind: 'toggle', class: 'document', label: 'Show the lacquer plate', role: 'switch', binds: [`items/${LACQUER_PART}/visible`], default: false } } });
}

interface FurnaceLobe { lobe: string; full: number | [number, number]; half: JsonObject; fieldFull: JsonObject }
export const FURNACE_LOBES: FurnaceLobe[] = [
  { lobe: 'coat', full: 1, half: { coat: 0.5 }, fieldFull: { coat: 1 } },
  { lobe: 'sheen', full: 1, half: { sheen: { weight: 0.5, color: [1, 1, 1, 1] } }, fieldFull: { sheen: { weight: 1, color: [1, 1, 1, 1] } } },
  { lobe: 'translucency', full: 1, half: { translucency: { kind: 'thin', amount: 0.5 } }, fieldFull: { translucency: { kind: 'thin', amount: 1 } } },
  { lobe: 'transmission', full: 1, half: { transmission: 0.5 }, fieldFull: { transmission: 1 } },
  { lobe: 'subsurface', full: 1, half: { subsurface: { weight: 0.5 } }, fieldFull: { subsurface: { weight: 1 } } },
  { lobe: 'specular_level', full: 1, half: { specular_level: 0.5 }, fieldFull: { specular_level: 1 } },
  { lobe: 'anisotropy', full: [1, 0], half: { anisotropy: { strength: 0.5, rotation: 0 } }, fieldFull: { anisotropy: { strength: 1, rotation: 0 } } },
  { lobe: 'diffuse_roughness', full: 1, half: { diffuse_roughness: 0.5 }, fieldFull: { diffuse_roughness: 1 } },
];
export const FURNACE_SIZE: Size = [640, 320];
const WHITE: JsonObject = { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0.5 };
const ballAt = (k: number): V3 => [-0.75 + 0.5 * (k % 4), k < 4 ? 0.25 : -0.25, 0];
export function furnaceDoc(fromOutputs: boolean): JsonObject {
  const items: Record<string, JsonObject> = { cam: ortho(2), sky: FURNACE_SKY };
  FURNACE_LOBES.forEach((l, k) => {
    const value = Array.isArray(l.full) ? vec2(l.full) : f32(l.full);
    if (fromOutputs) items[`full_${l.lobe}`] = materialOp(`#486 AC6: ${l.lobe} at full strength.`, { x: value }, { [l.lobe]: 'x' });
    items[`white_${l.lobe}`] = material({ ...WHITE, ...(fromOutputs ? l.half : l.fieldFull) }, fromOutputs ? `full_${l.lobe}` : undefined);
    items[`ball_${l.lobe}`] = ball(0.2, ballAt(k), `white_${l.lobe}`);
  });
  return sessionDoc(fromOutputs ? 'furnace-outputs' : 'furnace-fields', FURNACE_SIZE, items);
}

export interface Created { items: string[]; feature_set: string; target: string }
export interface ViewRow { frame: number; session: string; drawn: boolean; created: Created[] }
export interface Live { views: ViewRow[]; sessions: JsonObject[] }
export const liveCall = (frames: number, session: string, doc: string, size: Size, events: JsonObject[]): JsonObject =>
  ({ call: 'live', look: PLAIN_LOOK, fps: 30, frames, sessions: [{ session, doc, size, writer: WRITER }], events });
export const inputAt = (frame: number, session: string, control: string, value: JsonValue): JsonObject => ({ frame, input: { session, control, value } });
export function liveReply(reply: JsonObject, what: string): Live {
  answered(reply, what);
  const views: ViewRow[] = [];
  for (const [i, f] of objs(reply['frames'], `${what}: frames`).entries()) {
    const frame = f['frame'] as number;
    for (const [j, v] of objs(f['views'], `${what}: frames[${i}].views`).entries()) {
      const at = `${what}: frames[${i}].views[${j}]`;
      views.push({
        frame, session: str(v['session'], `${at}.session`), drawn: v['drawn'] === true,
        created: objs(v['created'], `${at}.created`).map((c, k) => ({
          items: arr(c['items'], `${at}.created[${k}].items`).map((x) => String(x)), feature_set: String(c['feature_set']), target: String(c['target']),
        })),
      });
    }
  }
  return { views, sessions: objs(reply['sessions'], `${what}: sessions`) };
}
export function sessionRow(live: Live, session: string): JsonObject {
  const s = live.sessions.find((x) => x['session'] === session);
  expect(s, `the live reply has a row for ${session}: ${shown(live.sessions)}`).toBeDefined();
  return s!;
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash as string}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
interface Linear { at: (x: number, y: number) => Rgb }
function readLinear(out: string, hash: JsonValue | undefined, size: Size, what: string): Linear {
  const file = readNamed(out, hash, 'f32', what);
  expect(file.length, `${what} holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { at: (x, y) => { const o = (y * size[0] + x) * 16; return [file.readFloatLE(o), file.readFloatLE(o + 4), file.readFloatLE(o + 8)]; } };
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
interface Ids { width: number; height: number; at: (x: number, y: number) => string | null }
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

export interface Drawn { name: string; linear: Linear; ids: Ids }
export function drawOnMetal(bin: string, out: string, docs: { name: string; doc: JsonObject }[]): Drawn[] {
  const size = (d: JsonObject): Size => d['size'] as Size;
  const calls = docs.map((d) => ({ call: 'view3d', doc: writeJson(out, d.name, d.doc), look: PLAIN_LOOK, size: size(d.doc), frames: 1, capture: [0], targets: ['linear', 'ids'] }));
  return runGpu(bin, out, calls, 'metal').map((r, i) => {
    const { name, doc } = docs[i]!;
    answered(r, name);
    const frame = objs(r['frames'], `${name}: frames`).find((f) => f['frame'] === 0);
    expect(frame, `${name}: frame 0 is in the reply`).toBeDefined();
    return { name, linear: readLinear(out, frame!['linear'], size(doc), `${name}: linear`), ids: readIds(out, frame!, name) };
  });
}

function insideAt(ids: Ids, part: string, x: number, y: number, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (ids.at(x + dx, y + dy) !== part) return false;
  return true;
}
export function samePartPixels(a: Drawn, b: Drawn, part: string, r: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < a.ids.height; y++) for (let x = 0; x < a.ids.width; x++) {
    if (insideAt(a.ids, part, x, y, r) && insideAt(b.ids, part, x, y, r)) out.push({ x, y });
  }
  return out;
}
export const lum = (c: Rgb): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export function furnaceBackground(d: Drawn): string[] {
  let worst = 0; let at = '';
  for (let y = 0; y < d.ids.height; y += 4) for (let x = 0; x < d.ids.width; x += 4) {
    if (d.ids.at(x, y) !== null) continue;
    for (const v of d.linear.at(x, y)) if (Math.abs(v - 1) > worst) { worst = Math.abs(v - 1); at = `(${x}, ${y})`; }
  }
  return worst > 0.01 ? [`${d.name}: the furnace's background isn't radiance 1 within 1% (${(worst * 100).toFixed(2)}% off at ${at})`] : [];
}
