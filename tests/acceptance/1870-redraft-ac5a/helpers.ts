import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;
const MIB = 1024 * 1024;

export const CRITERION = '#1870.623f0895';
export const BASE_COMMIT = '7fe43323b4be5029174f43eb04fe07f8ccef9769';
export const RECORD_FILE = join(HERE, 'base-record.json');
export const RECORD_ENV = 'DEEP_1870_AC5A_RECORD';
export const SIZE: [number, number] = [320, 240];
export const SESSION = 'sess-alpha';
export const DOC = (n: number): string => `01JB1870A5${String(n).padStart(16, '0')}`;
const DEVICE_ERROR_KINDS = ['validation', 'out_of_memory', 'internal'];

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown, at = 1200): string => JSON.stringify(v)?.slice(0, at) ?? 'undefined';
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
function failInconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
function buildDeepShow(): string {
  const args = ['build', '--locked', '--bin', 'deep-show'];
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', NO_COLOR: '1' };
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') return 'BLOCKED: cargo is not on this machine';
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useDeepShowBinary(): () => string {
  let dir = '';
  let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1870-ac5a-bin-'));
    error = buildDeepShow();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-show')), join(dir, exe('deep-show')), constants.COPYFILE_FICLONE);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (error.startsWith('BLOCKED:')) throw Error(error);
    expect(error, 'deep-show builds: cargo build --locked --bin deep-show').toBe('');
    return join(dir, exe('deep-show'));
  };
}

export function useEvidenceDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1870-ac5a-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function withOrders(items: Record<string, JsonObject>, layer: string | null): JsonObject {
  const out: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(k++).padStart(3, '0')}`, ...(layer ? { layer } : {}), ...item };
  return out;
}
const camera = (): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position: [2.5, 2, 3.5], target: [0, 0.5, 0], fov: 50 } });
const box = (): JsonObject => ({ kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] } });
const sun = (): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } });
const envelope = (title: string): JsonObject => ({
  format: 1, profile: 'scene', title, description: `${title}: a #1870 acceptance fixture.`, size: [...SIZE], seed: 1870, camera: 'cam',
  requires: { modules: { scene3d: '^1' } }, transport: { span: '1s' },
});

export function storedOneBoxNoLight(id: string): JsonObject {
  return {
    ...envelope('One box, no light'), id,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: withOrders({ cam: camera(), box: box() }, 'main'),
  };
}

export function sentOneBoxWithSun(): JsonObject {
  return { ...envelope('One box under a sun'), items: withOrders({ cam: camera(), box: box(), sun: sun() }, null) };
}

export function scenario(evidence: string, stored: Record<string, JsonObject | null>, calls: JsonObject[]): JsonObject {
  const panels: JsonObject = {};
  const docs: JsonObject = {};
  Object.entries(stored).forEach(([id, document], i) => {
    panels[`p${i + 1}`] = { rect: [0, 0, 1280, 800] };
    docs[id] = { panel: `p${i + 1}`, ...(document ? { document } : {}) };
  });
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Test agent alpha: clean 3D render-back', process: { pid: 4100, start: 1_000 } } },
    panels, docs, calls,
  };
}

export const renderBackCall = (doc: string, rev: number): JsonObject =>
  ({ call: 'render_back', session: SESSION, doc, t: 0, rev, size: [...SIZE] });
export const deepShowWithPixelsCall = (doc: string, document: JsonObject): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc, document, t: '0s', size: [...SIZE], include: ['issues', 'pixels'] });

export function runDeepShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const label = `deep-show run (${what})`;
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within its timeout`);
  if (run.error) throw Error(`${label}: ${run.error.message}`);
  expect(run.status, `${label} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(answer['ok'], `${label} answers the scenario ok: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${label}: replies`).map((r, i) => obj(r, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return replies;
}

export function raisedIssues(reply: JsonObject): JsonObject[] {
  const list = Array.isArray(reply['issues']) ? reply['issues'] : [];
  return list.filter((i): i is JsonObject => isObject(i) && (i['severity'] === 'error' || DEVICE_ERROR_KINDS.includes(String(i['code']))));
}

export function expectPresentedRaisingNothing(reply: JsonObject, what: string): void {
  if (reply['reason'] === 'unsupported_platform' || reply['code'] === 'unsupported_platform') failInconclusive(`${what}: this machine has no GPU to draw it (${shown(reply, 300)})`);
  expect(raisedIssues(reply), `${what} raises nothing; reply: ${shown(reply)}`).toEqual([]);
  expect(reply['outcome'], `${what} is presented, not ${String(reply['outcome'])} with reason ${String(reply['reason'])}; reply: ${shown(reply)}`).toBe('presented');
}

interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file: Buffer): Image {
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

export function snapshotPixelHash(evidence: string, reply: JsonObject, what: string): string {
  const first = arr(reply['snapshots'], `${what}: snapshots`)[0];
  const sha = isObject(first) ? first['sha256'] : undefined;
  expect(typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha), `${what} gives a snapshot: ${shown(reply)}`).toBe(true);
  const file = join(evidence, (sha as string).slice(0, 2), (sha as string).slice(2));
  expect(existsSync(file), `${what}: the evidence store holds snapshot ${String(sha)}`).toBe(true);
  const image = decodePng(readFileSync(file));
  expect([image.width, image.height], `${what}: the snapshot is at the size asked`).toEqual(SIZE);
  const head = Buffer.alloc(8); head.writeUInt32BE(image.width, 0); head.writeUInt32BE(image.height, 4);
  return createHash('sha256').update(head).update(image.rgba).digest('hex');
}

const recording = (): boolean => process.env[RECORD_ENV] === '1';
function readRecord(): Record<string, string> {
  if (!existsSync(RECORD_FILE)) return {};
  return JSON.parse(readFileSync(RECORD_FILE, 'utf8')) as Record<string, string>;
}
function headCommit(): string {
  const run = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' });
  return (run.stdout ?? '').trim();
}

export function expectSameHashAsMergeBase(key: string, hash: string, what: string): void {
  if (recording()) {
    expect(headCommit(), `${RECORD_ENV}=1 records the merge base's hash only on the merge base ${BASE_COMMIT}`).toBe(BASE_COMMIT);
    writeFileSync(RECORD_FILE, `${JSON.stringify({ ...readRecord(), commit: BASE_COMMIT, [key]: hash }, null, 2)}\n`);
    return;
  }
  const record = readRecord();
  expect(record['commit'], `${RECORD_FILE} holds the merge base's hashes, recorded at ${BASE_COMMIT} with ${RECORD_ENV}=1`).toBe(BASE_COMMIT);
  const base = record[key];
  expect(typeof base === 'string' && /^[0-9a-f]{64}$/.test(base), `${RECORD_FILE} holds the merge base's pixel hash for ${key}; record it on the base with ${RECORD_ENV}=1`).toBe(true);
  expect(hash, `${what} has the merge base's pixel hash ${String(base)}, not ${hash}`).toBe(base);
}
