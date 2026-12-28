import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const AC5 = 'AC5 #1870.623f0895';
export const BASE = '7fe43323b4be5029174f43eb04fe07f8ccef9769';
export const RECORD = join(HERE, 'base-record.json');
export const RECORDING = process.env['DEEP_1870_AC5B_RECORD'] === '1';
export const RAISED_KINDS = ['validation', 'out_of_memory', 'internal'];

export const SIZE: [number, number] = [320, 240];
export const SESSION = 'sess-1870';
export const DOC = '01JB1870C000000000000000AC';

export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function cleanDocument(): JsonObject {
  const item = (id: string, order: string, kind: string, params: JsonObject, extra: JsonObject = {}): JsonObject =>
    ({ id, name: id, order, kind, params, ...extra });
  return {
    format: 1, profile: 'scene', title: 'One lit box', description: 'A #1870 acceptance fixture: one box under a sun, which draws clean.',
    size: SIZE, camera: 'cam', transport: { span: '1s' },
    requires: { modules: { scene3d: '^1' } },
    items: {
      cam: item('cam', 'a0', 'camera@1', { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 }),
      box: item('box', 'a1', 'mark.box@1', { size: [2, 2, 2], paint: { fill: { role: 'accent' } } }, { at: { pos: [0, 0, 0] } }),
      sun: item('sun', 'a2', 'light.sun@1', { illuminance: 3, color: [1, 1, 1], shadow: false }, { at: { rot: [-45, 30, 0] } }),
    },
  };
}

export const showWithPixels = (): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc: DOC, document: cleanDocument(), t: '0s', size: SIZE, include: ['pixels'] });
export const showWithoutPixels = (): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc: DOC, document: cleanDocument(), t: '0s', size: SIZE });
export const renderBack = (): JsonObject => ({ call: 'render_back', session: SESSION, doc: DOC, t: 0, rev: 1, size: SIZE });

function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-1870', name: 'Test agent: #1870 clean render-back', process: { pid: 4100, start: 1_000 } } },
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    calls,
  };
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show'];

function buildShow(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useShow(): () => string {
  let dir = '';
  let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1870-ac5b-bin-'));
    error = buildShow();
    if (error === '') copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', exe('deep-show')), join(dir, exe('deep-show')));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `deep-show builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, exe('deep-show'));
  };
}

export function useEvidence(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1870-ac5b-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario(evidence, calls))}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`deep-show run (${what}): ${run.error.message}`);
  expect(run.status, `deep-show run (${what}) exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const answer = JSON.parse((run.stdout ?? '').trim().split('\n')[0] ?? 'null') as JsonValue;
  expect(isObject(answer) && answer['ok'], `deep-show run (${what}) answers the scenario ok: ${shown(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length, `deep-show run (${what}) gives one reply per call: ${shown(replies)}`).toBe(true);
  return (replies as JsonValue[]).map((r) => (isObject(r) ? r : {}));
}

export function expectRaisesNothing(reply: JsonObject, what: string): void {
  if (reply['code'] === 'unsupported_platform' || reply['reason'] === 'unsupported_platform') expect.fail(`BLOCKED: ${what} found no GPU to draw on: ${shown(reply)}; this is not a pass`);
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const raised = issues.filter((i) => RAISED_KINDS.includes(String(i['code'])) || RAISED_KINDS.includes(String(i['kind'])));
  expect(raised, `${what} carries no issue naming a device error kind (${RAISED_KINDS.join(', ')}): ${shown(reply)}`).toEqual([]);
  const errors = issues.filter((i) => i['severity'] === 'error');
  expect(errors, `${what} carries no error issue: ${shown(reply)}`).toEqual([]);
  expect(reply['code'], `${what} is not refused: ${shown(reply)}`).toBeUndefined();
  expect(reply['outcome'], `${what} is presented, never not_presented: ${shown(reply)}`).toBe('presented');
  expect(reply['reason'], `${what} gives no reason for not presenting: ${shown(reply)}`).toBeUndefined();
}

interface Image { width: number; height: number; rgba: Uint8Array }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('the snapshot is not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`the snapshot PNG is depth ${depth}, color type ${color}, interlace ${interlace}; the reader takes 8-bit RGB or RGBA, no interlace`);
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

function pixelHashOf(image: Image): string {
  const head = Buffer.alloc(8); head.writeUInt32BE(image.width, 0); head.writeUInt32BE(image.height, 4);
  return createHash('sha256').update(head).update(image.rgba).digest('hex');
}

function pixelAt(image: Image, x: number, y: number): number[] {
  const o = (y * image.width + x) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!];
}

export interface Snapshot { sha256: string; pixelHash: string; width: number; height: number }

export function snapshotOf(evidence: string, reply: JsonObject, what: string): Snapshot {
  const list = reply['snapshots'];
  expect(Array.isArray(list) && list.length >= 1, `${what} carries a snapshot: ${shown(reply)}`).toBe(true);
  const first = (list as JsonValue[])[0];
  const sha = isObject(first) ? first['sha256'] : undefined;
  expect(typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha), `${what}'s snapshot names its sha256: ${shown(first)}`).toBe(true);
  const file = join(evidence, (sha as string).slice(0, 2), (sha as string).slice(2));
  expect(existsSync(file), `${what}'s snapshot ${String(sha)} is in the evidence store`).toBe(true);
  const bytes = readFileSync(file);
  expect(sha256(bytes), `${what}'s snapshot file hashes to the sha256 it is named by`).toBe(sha);
  const image = decodePng(bytes);
  expect([image.width, image.height], `${what}'s snapshot is at the size asked`).toEqual(SIZE);
  const centre = pixelAt(image, SIZE[0] / 2, SIZE[1] / 2);
  const corner = pixelAt(image, 4, 4);
  expect(Math.max(...centre.map((v, k) => Math.abs(v - corner[k]!))), `${what}'s snapshot draws the box: its centre ${centre} against the corner's ${corner}`).toBeGreaterThan(24);
  return { sha256: sha as string, pixelHash: pixelHashOf(image), width: image.width, height: image.height };
}

function machineModel(): string {
  const run = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' });
  return run.status === 0 ? (run.stdout ?? '').trim() : `${process.platform}-${process.arch}`;
}

function checkoutHead(): string {
  const run = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' });
  return run.status === 0 ? (run.stdout ?? '').trim() : '';
}

type Record = { base: string; machine: string; snapshots: { [name: string]: Snapshot } };

function readRecord(): Record | null {
  if (!existsSync(RECORD)) return null;
  return JSON.parse(readFileSync(RECORD, 'utf8')) as Record;
}

function writeRecord(name: string, snap: Snapshot): void {
  const head = checkoutHead();
  expect(head, `recording the merge base's hash runs on a checkout of ${BASE}, not ${head || 'an unknown commit'}`).toBe(BASE);
  const machine = machineModel();
  const old = readRecord();
  const kept = old && old.base === BASE && old.machine === machine ? old.snapshots : {};
  const record: Record = { base: BASE, machine, snapshots: { ...kept, [name]: snap } };
  writeFileSync(RECORD, `${JSON.stringify(record, null, 2)}\n`);
}

export function expectSameAsBase(name: string, snap: Snapshot, what: string): void {
  if (RECORDING) {
    writeRecord(name, snap);
    return;
  }
  const record = readRecord();
  if (record === null) expect.fail(`BLOCKED: no record of the merge base's hash at ${RECORD}; record it on the base with DEEP_1870_AC5B_RECORD=1 (README); this is not a pass`);
  expect(record.base, `the record is of the merge base ${BASE}`).toBe(BASE);
  const base = record.snapshots[name];
  if (base === undefined) expect.fail(`BLOCKED: the record at ${RECORD} holds no hash for ${name}; record it on the base with DEEP_1870_AC5B_RECORD=1 (README); this is not a pass`);
  const machine = machineModel();
  if (record.machine !== machine) expect.fail(`INCONCLUSIVE: the merge base's hash was recorded on ${record.machine}, this machine is ${machine}; record it here on the base; this is not a pass`);
  expect(snap.pixelHash, `${what}'s snapshot ${snap.sha256} has pixel hash ${snap.pixelHash}; on the merge base ${BASE.slice(0, 9)} it is ${base.pixelHash} (snapshot ${base.sha256})`).toBe(base.pixelHash);
}
