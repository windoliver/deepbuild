import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };
export type Xy = readonly [number, number];

vi.setConfig({ testTimeout: 1_800_000, hookTimeout: 3_600_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #1548.f2ab9a4a',
  2: 'AC2 #1548.ce481e2d',
  3: 'AC3 #1548.6e7a8916',
  4: 'AC4 #1548.f30ce366',
  5: 'AC5 #1548.2337450d',
} as const;

export type Planted = 'draws_old_camera' | 'rebuilds_marks_each_frame' | 'culls_nothing' | 'reuses_moved_raster';

export const shown = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${shown(v)}`).toBe(true);
  return v as number;
}
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v)}`).toBe('string');
  return v as string;
}
const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;
export const fixed = (n: number, digits = 2): string => n.toFixed(digits);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], words: string | RegExp, what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  const says = (f: string): boolean => (typeof words === 'string' ? f.includes(words) : words.test(f));
  expect(failures.some(says), `${what}: a failure says ${String(words)}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the live view draws and reads back these frames on macOS's Metal device; this is ${process.platform}`);
}

function cargoEnv(): NodeJS.ProcessEnv {
  const pinned = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  const path = existsSync(pinned) ? `${process.env['PATH'] ?? ''}${delimiter}${pinned}` : process.env['PATH'];
  return { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
}
function buildDeepGpu(): string {
  const args = ['build', '--locked', '--bin', 'deep-gpu'];
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv() });
  if (run.error) return `BLOCKED: cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export function useDeepGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1548-bin-'));
    error = buildDeepGpu();
    if (error === '') copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (): string => {
    expect(error, 'deep-gpu builds: cargo build --locked --bin deep-gpu').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1548-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function lines(bin: string, args: string[], input: JsonValue): JsonObject {
  const label = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within its timeout`);
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  const said = `stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`;
  const answers = (r.stdout ?? '').split('\n').filter((l) => l !== '').map((l, i) => {
    try { return obj(JSON.parse(l) as JsonValue, `${label}: line ${i + 1}`); } catch { return expect.fail(`${label}: line ${i + 1} is JSON; ${said}`); }
  });
  answers.forEach((a, i) => expect(a['ok'], `${label} accepted scenario ${i + 1}: ${shown(a)}`).toBe(true));
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); ${said}`).toBe(0);
  expect(answers.length, `${label}: one output line for the one scenario; ${said}`).toBe(1);
  return answers[0]!;
}
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const answer = lines(bin, ['run', ...(planted ? ['--planted', planted] : [])], { out, calls });
  const replies = arr(answer['replies'], 'deep-gpu run: replies').map((r, i) => obj(r, `deep-gpu run: replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  return replies;
}

const fixture = (name: string): JsonObject => JSON.parse(readFileSync(join(HERE, 'fixtures', name), 'utf8')) as JsonObject;
export const LOOK: JsonObject = fixture('look.json');
export const MARK: JsonObject = fixture('mark.json');
export const THREE_KINDS: JsonObject = fixture('three-kinds.json');
export const PAGE: Xy = [480, 270];
export const BOARD_SIZE: Xy = [1280, 800];

export interface BoardMark { x: number; y: number; w: number; h: number }
export const boardMark = (i: number): BoardMark => ({ x: (i % 100) * 12, y: Math.floor(i / 100) * 8, w: 8, h: 6 });
export function benchBoard(items: number): JsonObject {
  const document: JsonObject = {
    format: 1, profile: 'board', title: 'Bench board', description: `The #854 board: ${items} rects of one agent.`, size: [...BOARD_SIZE],
    layers: { 'alpha-main': { writer: 'agent:thread-alpha', title: 'Alpha', order: 'a1' } }, items: {},
  };
  const all = document['items'] as JsonObject;
  for (let i = 0; i < items; i++) {
    const id = `r${String(i).padStart(5, '0')}`;
    const m = boardMark(i);
    all[id] = { id, kind: 'rect@1', layer: 'alpha-main', name: id, order: `b${String(i).padStart(5, '0')}`, params: { box: [0, 0, m.w, m.h], paint: { fill: { role: 'muted' } } }, at: { pos: [m.x, m.y, 0] } };
  }
  return document;
}

function payload(doc: JsonObject): JsonObject {
  const p = clone(doc);
  delete p['id']; delete p['layers'];
  for (const item of Object.values(obj(p['items'], 'items'))) delete obj(item, 'an item')['layer'];
  return p;
}
export function writePayload(dir: string, name: string, doc: JsonObject): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(payload(doc)));
  return path;
}

export const VIEW = 'view';
export interface Session { session: string; doc: string; size: Xy }
export const pan = (frame: number, by: Xy, session = VIEW): JsonObject => ({ frame, camera: { session, pan: [...by] } });
export const zoom = (frame: number, by: number, at: Xy, session = VIEW): JsonObject => ({ frame, camera: { session, zoom: by, at: [...at] } });
export const upTo = (frames: number): number[] => Array.from({ length: frames }, (_, i) => i + 1);
export function liveCall(sessions: Session[], frames: number, events: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    call: 'live', look: LOOK, fps: 60, frames, events,
    sessions: sessions.map((s) => ({ session: s.session, writer: 'agent:a', doc: s.doc, size: [...s.size] })), ...extra,
  };
}
function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}
export function liveFrames(reply: JsonObject, frames: number, what: string): Map<number, JsonObject> {
  answered(reply, what);
  const listed = arr(reply['frames'], `${what}: frames`).map((f) => obj(f, `${what}: frames[]`));
  return new Map(upTo(frames).map((k) => {
    const frame = listed.find((f) => f['frame'] === k);
    expect(frame, `${what}: frame ${k} is in the reply`).toBeDefined();
    return [k, frame!];
  }));
}
export function liveRows(reply: JsonObject, frames: number, what: string, session = VIEW): Map<number, JsonObject> {
  answered(reply, what);
  const listed = arr(reply['sessions'], `${what}: sessions`).map((s) => obj(s, `${what}: sessions[]`)).find((s) => s['session'] === session);
  expect(listed, `${what}: the reply lists the session ${session}`).toBeDefined();
  expect(listed!['state'], `${what}: the session's document was admitted, not refused: ${shown(listed!['issues'])}`).not.toBe('refused');
  return new Map([...liveFrames(reply, frames, what)].map(([k, frame]) => {
    const row = arr(frame['views'], `${what}: frame ${k}: views`).map((v) => obj(v, `${what}: frame ${k}: views[]`)).find((v) => v['session'] === session);
    expect(row, `${what}: frame ${k} has the session ${session}'s view row: ${shown(frame)}`).toBeDefined();
    return [k, row!];
  }));
}

export interface Camera { pan: Xy; zoom: number }
export function cameraOf(row: JsonObject, what: string): Camera {
  const c = obj(row['camera'], `${what}: camera`);
  const p = arr(c['pan'], `${what}: camera.pan`).map((v, i) => num(v, `${what}: camera.pan[${i}]`));
  expect(p.length, `${what}: camera.pan is [x, y]`).toBe(2);
  return { pan: [p[0]!, p[1]!], zoom: num(c['zoom'], `${what}: camera.zoom`) };
}
export const sameCamera = (a: Camera, b: Camera): boolean =>
  Math.abs(a.zoom - b.zoom) < 1e-9 && Math.abs(a.pan[0] - b.pan[0]) < 1e-6 && Math.abs(a.pan[1] - b.pan[1]) < 1e-6;
export const cameraText = (c: Camera): string => `{pan: [${c.pan.join(', ')}], zoom: ${c.zoom}}`;

export interface Shot { width: number; height: number; rgba: Uint8Array; hash: string; png: Buffer; blank: boolean }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function decodePng(file: Buffer): { width: number; height: number; rgba: Uint8Array } {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw Error('not a PNG');
  let pos = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (pos < file.length) {
    const length = file.readUInt32BE(pos);
    const type = file.toString('latin1', pos + 4, pos + 8);
    const body = file.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    pos += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}; the reader takes 8-bit RGB/RGBA, no interlace`);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      if (pred === undefined) throw Error(`PNG filter ${filter}`);
      line[i] = (line[i]! + pred) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!;
      rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
function shotOf(png: Buffer, size: Xy, what: string): Shot {
  const im = decodePng(png);
  expect([im.width, im.height], `${what}: the frame is ${size.join(' × ')} px`).toEqual([...size]);
  let blank = true;
  for (let i = 4; i < im.rgba.length && blank; i++) blank = im.rgba[i] === im.rgba[i % 4];
  return { ...im, hash: sha256(im.rgba), png, blank };
}
function finalPng(out: string, name: JsonValue | undefined, what: string): Buffer {
  const hash = str(name, `${what}: its PNG's SHA-256 (final)`);
  expect(hash, `${what}: final is a SHA-256`).toMatch(SHA);
  const path = join(out, `${hash}.png`);
  expect(existsSync(path), `${what}: ${hash}.png is under out`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}: the file is named by its SHA-256`).toBe(hash);
  return bytes;
}
export function shownAt(out: string, rows: Map<number, JsonObject>, k: number, size: Xy, what: string): Shot {
  for (let j = k; j >= 1; j--) {
    const row = rows.get(j);
    if (row?.['drawn'] === true) return shotOf(finalPng(out, row['final'], `${what}: frame ${j}`), size, `${what}: frame ${j}`);
  }
  return expect.fail(`${what}: no frame was drawn by frame ${k}: ${shown([...rows.values()].slice(0, k))}`);
}

export interface Centroid { x: number; y: number; area: number }
export function accentCentroid(shot: Shot): Centroid {
  let top = 0;
  for (let i = 1; i < shot.rgba.length; i += 4) top = Math.max(top, shot.rgba[i]!);
  let sum = 0; let sx = 0; let sy = 0;
  if (top === 0) return { x: Number.NaN, y: Number.NaN, area: 0 };
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      const w = shot.rgba[(y * shot.width + x) * 4 + 1]! / top;
      if (w < 0.02) continue;
      sum += w; sx += w * (x + 0.5); sy += w * (y + 0.5);
    }
  }
  return { x: sx / sum, y: sy / sum, area: sum };
}

export interface Box { id: string; x0: number; y0: number; x1: number; y1: number }
export function differingByItem(a: Shot, b: Shot, boxes: readonly Box[]): Map<string, { count: number; first: Xy }> {
  const out = new Map<string, { count: number; first: Xy }>();
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const o = (y * a.width + x) * 4;
      if (a.rgba[o] === b.rgba[o] && a.rgba[o + 1] === b.rgba[o + 1] && a.rgba[o + 2] === b.rgba[o + 2] && a.rgba[o + 3] === b.rgba[o + 3]) continue;
      const hit = boxes.filter((bx) => x + 0.5 >= bx.x0 && x + 0.5 <= bx.x1 && y + 0.5 >= bx.y0 && y + 0.5 <= bx.y1).map((bx) => bx.id);
      for (const id of hit.length ? hit : ['(no item)']) {
        const seen = out.get(id);
        if (seen) seen.count += 1; else out.set(id, { count: 1, first: [x, y] });
      }
    }
  }
  return out;
}
export function holdsInk(shot: Shot, box: Box): boolean {
  for (let y = Math.max(0, Math.floor(box.y0)); y < Math.min(shot.height, Math.ceil(box.y1)); y++) {
    for (let x = Math.max(0, Math.floor(box.x0)); x < Math.min(shot.width, Math.ceil(box.x1)); x++) {
      const o = (y * shot.width + x) * 4;
      if (shot.rgba[o]! + shot.rgba[o + 1]! + shot.rgba[o + 2]! > 30) return true;
    }
  }
  return false;
}
