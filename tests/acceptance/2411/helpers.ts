import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };

vi.setConfig({ testTimeout: 1_800_000, hookTimeout: 3_600_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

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
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v)}`).toBe('string');
  return v as string;
}
const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the live view and deep-show draw these frames on macOS's Metal device; this is ${process.platform}`);
}
const GPU_ABSENT = new Set(['unsupported_platform', 'gpu_unavailable', 'no_gpu', 'no_adapter']);
export function answered(reply: JsonObject, what: string): JsonObject {
  if (typeof reply['code'] === 'string' && GPU_ABSENT.has(reply['code'])) inconclusive(`${what} reports ${reply['code']}`);
  return reply;
}

type Build = 'deep-gpu' | 'deep-show';
function cargoEnv(): NodeJS.ProcessEnv {
  const pinned = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  const path = existsSync(pinned) ? `${process.env['PATH'] ?? ''}${delimiter}${pinned}` : process.env['PATH'];
  return { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
}
function cargoBuild(bin: Build): string {
  const args = ['build', '--locked', '--bin', bin];
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv() });
  if (run.error) return `BLOCKED: cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export function useBins(): (b: Build) => string {
  let dir = '';
  const made = new Map<Build, string>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2411-bin-'));
    for (const b of ['deep-gpu', 'deep-show'] as const) {
      const error = cargoBuild(b);
      if (error === '') copyFileSync(join(targetDir(), 'debug', b), join(dir, b));
      made.set(b, error);
    }
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (b: Build): string => {
    expect(made.get(b), `${b} builds: cargo build --locked --bin ${b}`).toBe('');
    return join(dir, b);
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2411-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function lines(bin: string, inputs: JsonValue[]): JsonObject[] {
  const label = `${bin.split(/[\\/]/).at(-1)} run`;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${inputs.map((v) => JSON.stringify(v)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within its timeout`);
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  const said = `stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`;
  const answers = (r.stdout ?? '').split('\n').filter((l) => l !== '').map((l, i) => {
    try { return obj(JSON.parse(l) as JsonValue, `${label}: line ${i + 1}`); } catch { return expect.fail(`${label}: line ${i + 1} is JSON; ${said}`); }
  });
  answers.forEach((a, i) => expect(a['ok'], `${label} accepted scenario ${i + 1}: ${shown(a)}`).toBe(true));
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); ${said}`).toBe(0);
  expect(answers.length, `${label}: one output line per input line; ${said}`).toBe(inputs.length);
  return answers;
}
function repliesOf(answer: JsonObject, calls: JsonValue | undefined, what: string): JsonObject[] {
  const replies = arr(answer['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(calls, 'calls').length);
  return replies;
}

export interface Frame { hash: string; width: number; height: number; rgba: Uint8Array; colors: number; offModal: number }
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
export function frameOf(png: Buffer, what: string): Frame {
  let im: { width: number; height: number; rgba: Uint8Array };
  try { im = decodePng(png); } catch (e) { return expect.fail(`${what}: ${(e as Error).message}`); }
  expect([im.width, im.height], `${what}: the frame is the document's ${SIZE.join(' × ')} px`).toEqual([...SIZE]);
  const counts = new Map<number, number>();
  const words = new Uint32Array(im.rgba.buffer, im.rgba.byteOffset, im.rgba.length / 4);
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  let modal = 0;
  for (const n of counts.values()) modal = Math.max(modal, n);
  return { hash: sha256(im.rgba), width: im.width, height: im.height, rgba: im.rgba, colors: counts.size, offModal: 1 - modal / words.length };
}
export const textured = (f: Frame): boolean => f.colors >= 32 && f.offModal >= 0.05;
export const measure = (f: Frame): string => `${f.colors} distinct colors, ${(f.offModal * 100).toFixed(1)}% of pixels off its most common color`;

const fixture = (name: string): JsonObject => JSON.parse(readFileSync(join(HERE, 'fixtures', name), 'utf8')) as JsonObject;
export const SIZE = [480, 270] as const;
export const LOOK: JsonObject = fixture('look.json');
export const SHEET: JsonObject = fixture('aged-sheet.json');
export const FLICKS = 705_600_000;
export const FPS = 4;
export const seconds = (t: number): string => `${t / FLICKS} s`;
export const atQuarter = (k: number): number => (k * FLICKS) / FPS;

function payload(doc: JsonObject): JsonObject {
  const p = clone(doc);
  delete p['id']; delete p['layers'];
  for (const item of Object.values(obj(p['items'], 'items'))) delete obj(item, 'an item')['layer'];
  return p;
}
function named(out: string, hash: JsonValue | undefined, what: string): Buffer {
  const name = str(hash, `${what}: its PNG's SHA-256 (final)`);
  expect(name, `${what}: final is a SHA-256`).toMatch(SHA);
  const path = join(out, `${name}.png`);
  expect(existsSync(path), `${what}: ${name}.png is under out`).toBe(true);
  return readFileSync(path);
}

const SESSION = 'view';
export function liveView(bin: string, dir: string, times: readonly number[]): Map<number, Frame> {
  const out = join(dir, 'live');
  mkdirSync(out, { recursive: true });
  const doc = join(dir, 'aged-sheet.json');
  writeFileSync(doc, JSON.stringify(payload(SHEET)));
  const count = Math.max(...times.map((t) => Math.round((t * FPS) / FLICKS))) + 1;
  const call: JsonObject = { call: 'live', look: LOOK, fps: FPS, frames: count, capture: Array.from({ length: count }, (_, i) => i + 1), sessions: [{ session: SESSION, writer: 'agent:a', doc }] };
  const [answer] = lines(bin, [{ out, calls: [call] }]);
  const reply = answered(repliesOf(answer!, [call], 'deep-gpu run')[0]!, 'the live view');
  expect(reply['code'], `the live view was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const session = arr(reply['sessions'], 'the live view: sessions').map((s) => obj(s, 'the live view: sessions[]')).find((s) => s['session'] === SESSION);
  expect(session, 'the live view lists the session').toBeDefined();
  expect(session!['state'], `the live view admitted the document: ${shown(session!['issues'])}`).not.toBe('refused');
  const listed = arr(reply['frames'], 'the live view: frames').map((f) => obj(f, 'the live view: frames[]'));
  const rowAt = (k: number): JsonObject | undefined => {
    const frame = listed.find((f) => f['frame'] === k);
    return frame ? arr(frame['views'], `the live view: frame ${k}: views`).map((v) => obj(v, 'a view row')).find((v) => v['session'] === SESSION) : undefined;
  };
  const frames = new Map<number, Frame>();
  for (const t of times) {
    const k = Math.round((t * FPS) / FLICKS) + 1;
    let found: Frame | undefined;
    for (let j = k; j >= 1 && !found; j--) {
      const row = rowAt(j);
      if (row?.['drawn'] === true) found = frameOf(named(out, row['final'], `the live view's frame ${j}`), `the live view at ${seconds(t)}`);
    }
    if (!found) blocked(`the live view drew no frame by ${seconds(t)}: ${shown(listed)}`);
    if (!textured(found)) blocked(`the live view draws the fixture's paper at ${seconds(t)} with ${measure(found)}, so it shows no sheet to compare with`);
    frames.set(t, found);
  }
  expect(new Set([...frames.values()].map((f) => f.hash)).size, `the camera dollies across the sheet: the live view's frames at ${times.map(seconds).join(', ')} are ${times.length} pictures`).toBe(times.length);
  return frames;
}

export const DOC = '01JB2411D00000000000000001';
const YOU: JsonObject = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
const LICENSE: JsonObject = { id: 'Apache-2.0', terms: 'Apache License, version 2.0.', shareable: true, credit: 'Test fixture made by the #2411 acceptance tests.' };
export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}
export function deepShow(bin: string, evidence: string, calls: JsonObject[]): JsonObject[] {
  const sha = putEvidence(evidence, Buffer.from(JSON.stringify(LOOK)));
  const id = str(LOOK['id'], 'the look\'s id');
  const document: JsonObject = { ...payload(SHEET), look: { asset: `${id}@1`, theme: 'light' }, assets: { [id]: { sha256: sha, license: LICENSE } } };
  const all: JsonObject[] = [{ call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] }, ...calls];
  const scenario: JsonObject = { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } }, docs: { [DOC]: { panel: 'main' } }, calls: all };
  const [answer] = lines(bin, [scenario]);
  const replies = repliesOf(answer!, all, 'deep-show run');
  expect(replies[0]!['outcome'], `deep show presents the fixture: ${shown(replies[0])}`).toBe('presented');
  return replies.slice(1).map((r, i) => answered(r, `deep-show's ${String(calls[i]!['call'])}`));
}
export function exported(reply: JsonObject, out: string, what: string): Frame[] {
  expect(reply['outcome'], `${what} is exported: ${shown(reply)}`).toBe('exported');
  expect(existsSync(out), `${what} wrote ${out}`).toBe(true);
  return readdirSync(out).filter((f) => f.toLowerCase().endsWith('.png')).sort().map((f) => frameOf(readFileSync(join(out, f)), `${what}: ${f}`));
}
export function storedFrame(evidence: string, sha: JsonValue | undefined, what: string): Frame {
  const name = str(sha, `${what}: its pixels`);
  expect(name, `${what}: its pixels name a PNG by SHA-256`).toMatch(SHA);
  const path = join(evidence, name.slice(0, 2), name.slice(2));
  expect(existsSync(path), `${what}: its PNG ${name} is in the evidence store`).toBe(true);
  return frameOf(readFileSync(path), what);
}

export function sheetFailure(what: string, got: Frame, live: Frame): string | null {
  if (got.hash === live.hash) return null;
  let differ = 0; let worst = 0;
  for (let i = 0; i < got.rgba.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(got.rgba[i + c]! - live.rgba[i + c]!));
    if (d > 0) differ++;
    worst = Math.max(worst, d);
  }
  return `${what} isn't the live view's frame: pixel hash ${got.hash} against ${live.hash}; ${differ} of ${got.width * got.height} pixels differ, by up to ${worst} code values; it has ${measure(got)}, the live view ${measure(live)}`;
}
