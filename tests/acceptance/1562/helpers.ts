import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;
const MIB = 1024 * 1024;

export const CRITERIA = {
  1: '#1562.841d089f',
  2: '#1562.87a6b61d',
  3: '#1562.5ebd8c38',
  4: '#1562.3afd8158',
} as const;
export const ac = (n: keyof typeof CRITERIA): string => `AC${n} ${CRITERIA[n]}`;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown, at = 1200): string => JSON.stringify(v)?.slice(0, at) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n${failures.join('\n')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly RegExp[], what: string): void {
  expect(failures.length, `${what} fails`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => n.test(f)), `${what}: some failure matches ${n}; failures:\n${failures.join('\n')}`).toBe(true);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
function drawable(reply: JsonObject, what: string): void {
  if (/"(unsupported_platform|gpu_unavailable|no_device|no_gpu)"/.test(JSON.stringify(reply))) inconclusive(`${what}: this machine could not draw it (${shown(reply, 300)})`);
}

export const FLICKS = 705_600_000;
export const FPS = 60;

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
export function seededFrames(seed: number, n: number, from: number, to: number): number[] {
  const rnd = random(seed);
  const out = new Set<number>();
  while (out.size < n) out.add(from + Math.floor(rnd() * (to - from + 1)));
  return [...out].sort((a, b) => a - b);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export type BinName = 'deep-gpu' | 'deep-show';
function cargoBuild(names: readonly BinName[]): string {
  const args = ['build', '--locked', ...names.flatMap((n) => ['--bin', n])];
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', NO_COLOR: '1' };
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') return 'BLOCKED: cargo is not on this machine';
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export interface Bins { bin: (name: BinName) => string }
export function useBins(names: readonly BinName[]): Bins {
  let dir = '';
  let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1562-bin-'));
    error = cargoBuild(names);
    if (error === '') for (const n of names) copyFileSync(join(targetDir(), 'debug', exe(n)), join(dir, exe(n)), constants.COPYFILE_FICLONE);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    bin(name: BinName): string {
      if (error.startsWith('BLOCKED:')) throw Error(error);
      expect(error, `the binaries build: cargo build --locked ${names.map((n) => `--bin ${n}`).join(' ')}`).toBe('');
      return join(dir, exe(name));
    },
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1562-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function sub(root: string, name: string): string {
  const d = join(root, name);
  mkdirSync(d, { recursive: true });
  return d;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export const look = (): JsonObject => JSON.parse(readFileSync(join(HERE, 'fixtures', 'look.json'), 'utf8')) as JsonObject;

export const SIZE: [number, number] = [320, 240];
export const SPAN = 4;
export const MOVER = { size: [0.6, 0.6, 0.6] as V3, x0: -1.25, speed: 1.5, y: 0.3, z: 0 } as const;
export const BASE = { size: [2, 1, 2] as V3, pos: [0, 0.5, 0] as V3 } as const;
export const SLAB = { size: [0.8, 0.02, 0.8] as V3, pos: [0.5, 0.99, 0] as V3 } as const;
export const IDS = { mover: 'a_mover', base: 'b_base', slab: 'c_slab' } as const;

const box = (size: V3, pos: V3, role: string): JsonObject => ({ kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos } });
const plus = (p: V3, d: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];

function sceneDoc(id: string, title: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const withIds: JsonObject = {};
  let k = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(k++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a #1562 acceptance fixture.`, size: SIZE, seed: 1562, camera: 'cam',
    requires: { modules: { scene3d: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    transport: { span: `${SPAN}s` },
    ...extra,
    items: withIds,
  };
}
const camera = (): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position: [-2.5, 5, 9], target: [-2.5, 0.5, 0], fov: 55 } });

export function movingDoc(withSlab = true): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: camera(),
    [IDS.mover]: box(MOVER.size, [MOVER.x0, MOVER.y, MOVER.z], 'post'),
    [IDS.base]: box(BASE.size, BASE.pos, 'block'),
  };
  if (withSlab) items[IDS.slab] = box(SLAB.size, SLAB.pos, 'crate');
  return sceneDoc('doc-1562-moving', `Thin box beside a moving box${withSlab ? '' : ', no thin box'}`, items, {
    channels: {
      slide: { target: `items/${IDS.mover}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: MOVER.x0, interp: 'linear' }, k1: { t: `${SPAN}s`, value: MOVER.x0 - MOVER.speed * SPAN, interp: 'linear' } } },
    },
  });
}

export function touchingDoc(): JsonObject {
  const shift: V3 = [0.3, 0, 0.3];
  return sceneDoc('doc-1562-touching', 'Thin box, its base and a box touching the base', {
    cam: camera(),
    [IDS.mover]: box(MOVER.size, plus([MOVER.x0, MOVER.y, MOVER.z], shift), 'post'),
    [IDS.base]: box(BASE.size, plus(BASE.pos, shift), 'block'),
    [IDS.slab]: box(SLAB.size, plus(SLAB.pos, shift), 'crate'),
  }, {});
}

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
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
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export function pixelHash(image: Image): string {
  const head = Buffer.alloc(8); head.writeUInt32BE(image.width, 0); head.writeUInt32BE(image.height, 4);
  return createHash('sha256').update(head).update(image.rgba).digest('hex');
}
export type Rect = readonly [number, number, number, number];
export function differingPixels(a: Image, b: Image, r: Rect | null = null): number {
  if (a.width !== b.width || a.height !== b.height) return a.width * a.height;
  const [x0, y0, x1, y1] = r ?? [0, 0, a.width, a.height];
  let n = 0;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(a.height, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(a.width, Math.ceil(x1)); x++) {
    const o = (y * a.width + x) * 4;
    if (a.rgba[o] !== b.rgba[o] || a.rgba[o + 1] !== b.rgba[o + 1] || a.rgba[o + 2] !== b.rgba[o + 2] || a.rgba[o + 3] !== b.rgba[o + 3]) n++;
  }
  return n;
}

export type GpuPlanted = 'ties_rank_on_set_change';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted: GpuPlanted | null = null): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const label = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within its timeout`);
  if (run.error) throw Error(`${label}: ${run.error.message}`);
  expect(run.status, `${label} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(answer['ok'], `${label} answers the scenario ok: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${label}: replies`).map((r, i) => obj(r, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  replies.forEach((r, i) => drawable(r, `${label}: replies[${i}]`));
  return replies;
}

export interface Drawn { hash: string; image: Image }
export function drawFrames(bin: string, out: string, doc: string, from: number, frames: number, capture: readonly number[], planted: GpuPlanted | null = null): Map<number, Drawn> {
  const call: JsonObject = { call: 'view3d', doc, look: look(), size: SIZE, fps: FPS, from, frames, targets: ['final'], capture: [...capture] };
  const [reply] = runGpu(bin, out, [call], planted);
  const what = `view3d from ${from}, ${frames} frames${planted ? `, planted ${planted}` : ''}`;
  if (typeof reply!['code'] === 'string') expect.fail(`${what} answers ${String(reply!['code'])}: ${shown(reply)}`);
  const rows = arr(reply!['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  const got = new Map<number, Drawn>();
  for (const n of capture) {
    const row = rows.find((r) => r['frame'] === n);
    expect(row, `${what}: frame ${n} is in the reply`).toBeDefined();
    const name = row!['final'];
    expect(typeof name, `${what}: frame ${n} names its final PNG: ${shown(row)}`).toBe('string');
    const file = join(out, `${String(name)}.png`);
    expect(existsSync(file), `${what}: frame ${n}'s final PNG ${file} is written`).toBe(true);
    const image = decodePng(readFileSync(file));
    expect([image.width, image.height], `${what}: frame ${n} is drawn at the size asked`).toEqual(SIZE);
    got.set(n, { hash: pixelHash(image), image });
  }
  return got;
}

export function seekAgainstPlay(bin: string, dir: string, sought: readonly number[], planted: GpuPlanted | null = null): string[] {
  const doc = writeJson(dir, 'moving.json', movingDoc());
  const last = Math.max(...sought);
  const played = drawFrames(bin, sub(dir, 'play'), doc, 0, last + 1, sought, planted);
  const failures: string[] = [];
  for (const n of sought) {
    const seek = drawFrames(bin, sub(dir, `seek-${n}`), doc, n, 1, [n], planted).get(n)!;
    const play = played.get(n)!;
    if (seek.hash !== play.hash) failures.push(`frame ${n}: sought ${seek.hash.slice(0, 12)} and played ${play.hash.slice(0, 12)} differ at ${differingPixels(seek.image, play.image)} px`);
  }
  return failures;
}

export const SESSION = 'sess-alpha';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-alpha', name: 'Test agent alpha: tie ranks', process: { pid: 4100, start: 1_000 } } };
export const DOC = (n: number): string => `01JB1562D0${String(n).padStart(16, '0')}`;
export type ShowPlanted = 'render_back_keeps_first_ranks';
export function scenario(evidence: string, stored: Record<string, JsonObject>, calls: JsonObject[], planted: ShowPlanted | null = null): JsonObject {
  const panels: JsonObject = {};
  const docs: JsonObject = {};
  Object.entries(stored).forEach(([id, document], i) => {
    panels[`p${i + 1}`] = { rect: [0, 0, 1280, 800] };
    docs[id] = { panel: `p${i + 1}`, document };
  });
  return { evidence, sessions: SESSIONS, panels, docs, calls, ...(planted ? { planted } : {}) };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const label = `deep-show run (${what}${sc['planted'] ? `, planted ${String(sc['planted'])}` : ''})`;
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within its timeout`);
  if (run.error) throw Error(`${label}: ${run.error.message}`);
  expect(run.status, `${label} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${label}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(out[0]!) as JsonValue, `${label}: the answer`);
  expect(answer['ok'], `${label} answers the scenario ok: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${label}: replies`).map((r, i) => obj(r, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  replies.forEach((r, i) => drawable(r, `${label}: replies[${i}]`));
  return replies;
}
export const renderBack = (doc: string, seconds: number): JsonObject =>
  ({ call: 'render_back', session: SESSION, doc, t: seconds * FLICKS, rev: 0, size: [...SIZE] });

export interface Snap { image: Image; hash: string; reply: JsonObject }
export function snapshot(evidence: string, reply: JsonObject, what: string): Snap {
  if (typeof reply['code'] === 'string') expect.fail(`${what} answers ${String(reply['code'])}: ${shown(reply)}`);
  const first = arr(reply['snapshots'], `${what}: snapshots`)[0];
  const h = isObject(first) ? first['sha256'] : undefined;
  expect(typeof h === 'string' && /^[0-9a-f]{64}$/.test(h), `${what} gives a snapshot: ${shown(reply)}`).toBe(true);
  const file = join(evidence, (h as string).slice(0, 2), (h as string).slice(2));
  expect(existsSync(file), `${what}: the evidence store holds snapshot ${String(h)}`).toBe(true);
  const image = decodePng(readFileSync(file));
  expect([image.width, image.height], `${what}: the snapshot is at the size asked`).toEqual(SIZE);
  return { image, hash: pixelHash(image), reply };
}
export function visibleBoxes(reply: JsonObject): Map<string, Rect> {
  const out = new Map<string, Rect>();
  const rows = reply['visible'];
  if (!Array.isArray(rows)) return out;
  for (const r of rows) {
    if (!isObject(r) || typeof r['id'] !== 'string' || !Array.isArray(r['box']) || r['box'].length !== 4) continue;
    const [x, y, w, h] = r['box'] as number[] as [number, number, number, number];
    out.set(r['id'], [x, y, x + w, y + h]);
  }
  return out;
}
export function sameRenderBack(alone: Snap, after: Snap, what: string): string[] {
  if (alone.hash === after.hash) return [];
  const boxes = visibleBoxes(alone.reply);
  const named = [IDS.mover, IDS.base, IDS.slab]
    .map((id) => [id, boxes.has(id) ? differingPixels(alone.image, after.image, boxes.get(id)!) : null] as const)
    .map(([id, n]) => (n === null ? `${id} (not in the visible table)` : `${id} ${n} px`));
  return [`${what}: render-back of B at 2 s draws ${after.hash.slice(0, 12)}, alone ${alone.hash.slice(0, 12)}, ${differingPixels(alone.image, after.image)} px differ; by item: ${named.join(', ')}`];
}
