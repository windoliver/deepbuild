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
  if (process.platform !== 'darwin') inconclusive(`the app's window and deep-show draw these frames on macOS's Metal device; this is ${process.platform}`);
}
const GPU_ABSENT = new Set(['unsupported_platform', 'gpu_unavailable', 'no_gpu', 'no_adapter']);
export function answered(reply: JsonObject, what: string): JsonObject {
  if (typeof reply['code'] === 'string' && GPU_ABSENT.has(reply['code'])) inconclusive(`${what} reports ${reply['code']}`);
  return reply;
}

export type Build = 'deep-gpu' | 'deep-show';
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
    dir = mkdtempSync(join(tmpdir(), 'deep-5244c3-bin-'));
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5244c3-')); });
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
  expect([im.width, im.height], `${what}: the frame is the film's ${SIZE.join(' × ')} px`).toEqual([...SIZE]);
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
const DOCUMENT_LOOK: JsonObject = fixture('document-look.json');
const SHOT_LOOK: JsonObject = fixture('shot-look.json');
const FILM: JsonObject = fixture('shot-film.json');
const SHOT_LOOK_NAME = str(SHOT_LOOK['id'], 'the shot look\'s id');
export const FLICKS = 705_600_000;
export const FPS = 4;
export const seconds = (t: number): string => `${t / FLICKS} s`;
export const atQuarter = (k: number): number => (k * FLICKS) / FPS;

export type Film = 'shot-look' | 'document-look';
function filmOf(film: Film): JsonObject {
  const doc = clone(FILM);
  if (film === 'document-look') {
    delete obj(obj(doc['shots'], 'shots')['sheet'], 'shots.sheet')['look'];
    doc['id'] = 'document-sheet-film-5244';
  }
  return doc;
}
function named(out: string, hash: JsonValue | undefined, what: string): Buffer {
  const name = str(hash, `${what}: its PNG's SHA-256 (final)`);
  expect(name, `${what}: final is a SHA-256`).toMatch(SHA);
  const path = join(out, `${name}.png`);
  expect(existsSync(path), `${what}: ${name}.png is under out`).toBe(true);
  return readFileSync(path);
}

function windowFilm(bin: string, dir: string, film: Film, times: readonly number[]): Map<number, Frame> {
  const out = join(dir, `window-${film}`);
  mkdirSync(out, { recursive: true });
  const frameAt = (t: number): number => Math.round((t * FPS) / FLICKS);
  const capture = [...new Set(times.map(frameAt))];
  const call: JsonObject = {
    call: 'film2d', doc: filmOf(film), look: DOCUMENT_LOOK, fps: FPS, frames: Math.max(...capture) + 1, capture,
    ...(film === 'shot-look' ? { looks: { [SHOT_LOOK_NAME]: SHOT_LOOK } } : {}),
  };
  const what = `the app window's film of the ${film} fixture`;
  const [answer] = lines(bin, [{ out, calls: [call] }]);
  const reply = answered(repliesOf(answer!, [call], 'deep-gpu run')[0]!, what);
  expect(reply['code'], `${what} was played, not refused: ${shown(reply)}`).toBeUndefined();
  const rows = arr(reply['frames'], `${what}: frames`).map((f) => obj(f, `${what}: frames[]`));
  const frames = new Map<number, Frame>();
  for (const t of times) {
    const row = rows.find((r) => r['frame'] === frameAt(t));
    if (!row || typeof row['final'] !== 'string') blocked(`${what} captured no frame at ${seconds(t)}: ${shown(rows)}`);
    frames.set(t, frameOf(named(out, row['final'], `${what} at ${seconds(t)}`), `${what} at ${seconds(t)}`));
  }
  return frames;
}

export function windowShotLook(bin: string, dir: string, times: readonly number[]): Map<number, Frame> {
  const shot = windowFilm(bin, dir, 'shot-look', times);
  const document = windowFilm(bin, dir, 'document-look', times);
  for (const t of times) {
    const own = shot.get(t)!;
    if (!textured(own)) blocked(`the app window draws the shot's own paper at ${seconds(t)} with ${measure(own)}, so it shows no sheet to compare with`);
    if (own.hash === document.get(t)!.hash) blocked(`the app window draws the same frame at ${seconds(t)} whether or not the shot names its own look (${own.hash}), so it doesn't tell the shot's paper from the document's`);
  }
  return shot;
}
function windowDocumentLook(bin: string, dir: string, times: readonly number[]): Map<number, Frame> {
  const frames = windowFilm(bin, dir, 'document-look', times);
  for (const [t, f] of frames) if (!textured(f)) blocked(`the app window draws the document's paper at ${seconds(t)} with ${measure(f)}, so it shows no sheet to compare with`);
  return frames;
}

export const DOC = '01JB5244C30000000000000001';
const YOU: JsonObject = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
const LICENSE: JsonObject = { id: 'Apache-2.0', terms: 'Apache License, version 2.0.', shareable: true, credit: 'Test fixture made by the #5244 acceptance tests.' };
export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}
function presented(film: Film, evidence: string): JsonObject {
  const doc = filmOf(film);
  delete doc['id']; delete doc['layers'];
  for (const item of Object.values(obj(doc['items'], 'items'))) delete obj(item, 'an item')['layer'];
  const asset = (look: JsonObject): [string, JsonObject] => [str(look['id'], 'a look\'s id'), { sha256: putEvidence(evidence, Buffer.from(JSON.stringify(look))), license: LICENSE }];
  const looks = film === 'shot-look' ? [DOCUMENT_LOOK, SHOT_LOOK] : [DOCUMENT_LOOK];
  return { ...doc, look: { asset: `${str(DOCUMENT_LOOK['id'], 'the document look\'s id')}@1`, theme: 'light' }, assets: Object.fromEntries(looks.map(asset)) };
}
export function deepShow(bin: string, evidence: string, film: Film, calls: JsonObject[]): JsonObject[] {
  mkdirSync(evidence, { recursive: true });
  const all: JsonObject[] = [{ call: 'deep show', peer: YOU, doc: DOC, document: presented(film, evidence), include: ['issues'] }, ...calls];
  const scenario: JsonObject = { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } }, docs: { [DOC]: { panel: 'main' } }, calls: all };
  const [answer] = lines(bin, [scenario]);
  const replies = repliesOf(answer!, all, 'deep-show run');
  expect(replies[0]!['outcome'], `deep show presents the ${film} fixture: ${shown(replies[0])}`).toBe('presented');
  return replies.slice(1).map((r, i) => answered(r, `deep-show's ${String(calls[i]!['call'])}`));
}
export function exported(reply: JsonObject, out: string, what: string): Frame[] {
  expect(reply['outcome'], `${what} is exported: ${shown(reply)}`).toBe('exported');
  expect(existsSync(out), `${what} wrote ${out}`).toBe(true);
  return readdirSync(out).filter((f) => f.toLowerCase().endsWith('.png')).sort().map((f) => frameOf(readFileSync(join(out, f)), `${what}: ${f}`));
}
export function stills(bin: string, dir: string, film: Film, times: readonly number[]): Map<number, Frame> {
  const outs = times.map((_, i) => join(dir, `still-${film}-${i}`));
  const replies = deepShow(bin, join(dir, `evidence-${film}`), film, times.map((t, i) => ({ call: 'export', doc: DOC, out: outs[i]!, range: { still: { t } }, video: { codec: 'png_seq' } })));
  return new Map(times.map((t, i) => {
    const frames = exported(replies[i]!, outs[i]!, `the ${film} fixture's still at ${seconds(t)}`);
    expect(frames.length, `the ${film} fixture's still at ${seconds(t)} wrote one PNG`).toBe(1);
    return [t, frames[0]!];
  }));
}
export function documentLookStillsMatchingWindow(bin: (b: Build) => string, dir: string, times: readonly number[]): Map<number, Frame> {
  const window = windowDocumentLook(bin('deep-gpu'), dir, times);
  const drawn = stills(bin('deep-show'), dir, 'document-look', times);
  for (const t of times) {
    const failure = sheetFailure(`deep-show's still of the film whose shot names no look, at ${seconds(t)}`, drawn.get(t)!, window.get(t)!);
    if (failure) blocked(`deep-show and the app window already disagree on the document look's paper, so this suite can't read the shot's own look: ${failure}`);
  }
  return drawn;
}
export function storedFrame(evidence: string, sha: JsonValue | undefined, what: string): Frame {
  const name = str(sha, `${what}: its pixels`);
  expect(name, `${what}: its pixels name a PNG by SHA-256`).toMatch(SHA);
  const path = join(evidence, name.slice(0, 2), name.slice(2));
  expect(existsSync(path), `${what}: its PNG ${name} is in the evidence store`).toBe(true);
  return frameOf(readFileSync(path), what);
}

export function sheetFailure(what: string, got: Frame, window: Frame): string | null {
  if (got.hash === window.hash) return null;
  let differ = 0; let worst = 0;
  for (let i = 0; i < got.rgba.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(got.rgba[i + c]! - window.rgba[i + c]!));
    if (d > 0) differ++;
    worst = Math.max(worst, d);
  }
  return `${what} isn't the app window's frame: pixel hash ${got.hash} against ${window.hash}; ${differ} of ${got.width * got.height} pixels differ, by up to ${worst} code values; it has ${measure(got)}, the window ${measure(window)}`;
}
