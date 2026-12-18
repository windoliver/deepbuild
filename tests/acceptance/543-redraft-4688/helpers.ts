import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect, type TestContext } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;
export const BUILD_MS = 3_600_000;
export const TEST_MS = 3_600_000;
const RUN_MS = 1_200_000;

export const CRITERION = 'Budgets, on the reference Mac in the local preflight, compared with the merge base: a point on a 4,097 × 4,097 terrain plate resolves in under 0.1 ms at the gesture; a pick on a set of 10,000 rows in under 0.1 ms; a focus move in under 0.05 ms; filling a read region with a 16 KiB text entry in under 20 µs; and a document without these controls gains no work per frame';
export const ID = '#543.f5ff3dd2';
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const quoted = `#543.${sha256(CRITERION.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
if (quoted !== ID) throw Error(`the criterion as this suite quotes it hashes to ${quoted}, not ${ID}`);

export const FLICKS = 705_600_000;
export const MS = FLICKS / 1000;
export const STEP = FLICKS / 60;

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
export const CORES = os.cpus().length;
export const PLANTED_LOAD = 2 * CORES + 1;
(os as unknown as { loadavg: () => number[] }).loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const load = (): number => os.loadavg()[0] ?? Number.NaN;

export interface Verdict { status: string; limit: number; runs: number[]; margin?: number; reason?: string }
export interface Load { start: number; end: number }
interface Bench {
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  fingerprint: () => Record<string, unknown>;
  judgeLimit: (a: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }) => Verdict;
}
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
export function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const show = (v: unknown, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v, 300)}`).toBe(true);
  return v as number;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export const flat = (v: JsonValue | undefined): number[] => (Array.isArray(v) ? (v.flat(3) as JsonValue[]) : [v ?? null]).filter((x): x is number => typeof x === 'number');
export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Bin = 'deep-show' | 'deep-input';
function cargo(args: string[]): string {
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`);
  return '';
}
let binsDir = '';
const built = new Map<string, { bin: string; error: string }>();
function build(name: Bin, release: boolean): { bin: string; error: string } {
  const key = `${name}${release ? '-release' : ''}`;
  const known = built.get(key);
  if (known) return known;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-543-bins-'));
  const bin = join(binsDir, key);
  const error = cargo(['build', '--locked', ...(release ? ['--release'] : []), '--bin', name]);
  if (error === '') copyFileSync(join(TARGET, release ? 'release' : 'debug', name), bin);
  const out = { bin, error };
  built.set(key, out);
  return out;
}
export function prebuild(...wanted: [Bin, boolean][]): void {
  beforeAll(() => { for (const [name, release] of wanted) build(name, release); }, BUILD_MS); // deadline: a release build of deep-show from cold; this only turns a hang into a failure
}
export function binOf(name: Bin, release: boolean): string {
  const out = build(name, release);
  if (/cargo could not run/.test(out.error)) throw Error(`BLOCKED: ${out.error}: this machine lacks the Rust toolchain; this is not a pass`);
  expect(out.error, `${name} builds on this host: cargo build --locked${release ? ' --release' : ''} --bin ${name}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-543-')); made.push(d); return d; };
}
export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

const uleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value >>> 0;
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
const sleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value | 0;
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
};
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const wasmName = (s: string): number[] => [...uleb(Buffer.byteLength(s)), ...Buffer.from(s)];
const fnBody = (locals: number[], code: number[]): number[] => {
  const b = [...locals, ...code, 0x0b];
  return [...uleb(b.length), ...b];
};
export interface Program { bytes: Buffer; sha: string }
function wasm(readsAt: number, writesAt: number, stepLocals: number[], stepCode: number[]): Program {
  const global = (v: number): number[] => [0x7f, 0x00, 0x41, ...sleb(v), 0x0b];
  const exported = (n: string, kind: number, index: number): number[] => [...wasmName(n), kind, ...uleb(index)];
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([global(readsAt), global(writesAt)])),
    ...section(7, vec([exported('memory', 2, 0), exported('reads_at', 3, 0), exported('writes_at', 3, 1), exported('init', 0, 0), exported('step', 0, 1)])),
    ...section(10, vec([fnBody([0x00], []), fnBody(stepLocals, stepCode)])),
  ]);
  return { bytes, sha: sha256(bytes) };
}
export const TILES_AT = 4096;
export function tilesProgram(count: number): Program {
  return wasm(0, TILES_AT, [0x01, 0x01, 0x7f], [
    0x03, 0x40,
    0x20, 0x01, 0x41, ...sleb(2), 0x74,
    0x20, 0x01, 0x41, ...sleb(1), 0x71,
    0x36, 0x02, ...uleb(TILES_AT),
    0x20, 0x01, 0x41, ...sleb(1), 0x6a, 0x22, 0x01,
    0x41, ...sleb(count), 0x49, 0x0d, 0x00,
    0x0b,
  ]);
}
export const ECHO_READS_AT = 1024;
export const ECHO_WRITES_AT = 32768;
export function echoProgram(): Program {
  return wasm(ECHO_READS_AT, ECHO_WRITES_AT, [0x00], [
    0x41, ...sleb(ECHO_WRITES_AT),
    0x41, ...sleb(ECHO_READS_AT), 0x28, 0x02, 0x00,
    0x36, 0x02, 0x00,
  ]);
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer): number => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
export function atlasPng(): Buffer {
  const [w, h] = [16, 8];
  const colors = [[64, 112, 72], [104, 152, 96]];
  const raw = Buffer.alloc(h * (1 + 4 * w));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + 4 * w)] = 0;
    for (let x = 0; x < w; x++) {
      const c = colors[Math.floor(x / 8)]!;
      raw.set([c[0]!, c[1]!, c[2]!, 255], y * (1 + 4 * w) + 1 + 4 * x);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const SESSION = 'sess-543';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-543', name: 'Claude Code: game input budgets', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
export const DOC = (n: number): string => `01JB543D${String(n).padStart(18, '0')}`;
export const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #543 budget tests.' };

export function scenario(evidence: string, doc: string, panel: [number, number], calls: JsonObject[]): JsonObject {
  return { evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, panel[0], panel[1]] } }, docs: { [doc]: { panel: 'p1' } }, clock: CLOCK, display: [2560, 1600], calls };
}

export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  get now(): number { return this.t; }
  private add(c: JsonObject, gapMs: number): number {
    this.t += Math.round(gapMs * MS);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 0.001); }
  input(event: JsonObject, gapMs: number, timings = true): number { return this.add({ call: 'input', panel: 'p1', event, ...(timings ? { timings: true } : {}) }, gapMs); }
  click(p: [number, number], gapMs: number): [number, number] {
    return [this.input({ type: 'down', pos: p, button: 'primary' }, gapMs), this.input({ type: 'up', pos: p, button: 'primary' }, gapMs)];
  }
  key(key: string, gapMs: number, timings = true): number { return this.input({ type: 'key', key }, gapMs, timings); }
  paste(text: string): number { return this.input({ type: 'paste', text }, 100, false); }
  logic(doc: string, steps: number): number { return this.add({ call: 'logic', doc, steps, timings: true }, 1); }
}

export function presented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}
export const appendedOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['appended']) ? reply['appended'].filter(isObject) : []);
export function timingOf(reply: JsonObject, key: string, what: string): number {
  const t = obj(reply['timings'], `${what}: the reply's timings, asked with timings: true (${show(reply, 400)})`);
  return num(t[key], `${what}: timings.${key}`);
}

export interface Run { replies: JsonObject[]; idle: number | null; load: Load }
export function runTimed(bin: string, sc: JsonObject, what: string): Run {
  const start = load();
  const mark = bench.idleMark();
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: RUN_MS, killSignal: 'SIGKILL' }); // deadline: one deep-show run; this only turns a hang into a failure
  const idle = bench.idleSince(mark);
  const end = load();
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within ${RUN_MS / 60_000} minutes`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${redact(stdout.slice(0, 800))}; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  let parsed: JsonValue = lines[lines.length - 1] ?? '';
  try { parsed = JSON.parse(String(parsed)) as JsonValue; } catch { parsed = String(parsed); }
  const out = obj(parsed, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true); it answered ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return { replies, idle, load: { start, end } };
}

export function inputRun(bin: string, lines: JsonObject[], what: string): JsonObject[] {
  const r = spawnSync(bin, ['input'], { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_MS, killSignal: 'SIGKILL' }); // deadline: one deep-input session list; this only turns a hang into a failure
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer per session`).toBe(lines.length);
  return out.map((l, i) => {
    let parsed: JsonValue;
    try { parsed = JSON.parse(l) as JsonValue; } catch { parsed = l; }
    const a = obj(parsed, `${what}: answer ${i}`);
    expect(a['ok'], `${what}: answer ${i} plays the session (ok: true): ${show(a, 800)}`).toBe(true);
    return a;
  });
}

const MACHINE = /none of |power \(mains\) is|Low Power Mode is|thermal state is|the macOS build is missing/;
export interface Reading { ns: number; run: Run }
export function judged(ctx: TestContext, what: string, limitNs: number, readings: Reading[]): void {
  expect(readings.length, `${what}: five runs after the warm-up`).toBe(5);
  const loads = readings.map((r) => r.run.load);
  const idle = readings.map((r) => r.run.idle);
  expect(loads.every((l) => l.start > CORES && l.end > CORES), `${what}: the one-minute load is pinned at ${PLANTED_LOAD}, above the ${CORES} cores, at every run's start and end, so only the cores left idle can call a run loaded: ${show(loads)}`).toBe(true);
  const verdict = bench.judgeLimit({ limit: limitNs, runs: readings.map((r) => r.ns), fingerprint: bench.fingerprint(), loads, idle });
  const runs = readings.map((r, k) => `run ${k + 1}: ${(r.ns / 1000).toFixed(3)} µs, ${r.run.idle === null ? 'idle not read' : `${(r.run.idle / 1000).toFixed(2)} cores idle`}`).join('; ');
  const shown = `${verdict.status} against ${limitNs / 1000} µs (${runs})${verdict.reason ? `; ${verdict.reason}` : ''}`;
  console.log(`${ID} ${what}: ${shown}`);
  if (verdict.status === 'INCONCLUSIVE') {
    const fit = !MACHINE.test(verdict.reason ?? '') && idle.every((c) => c !== null && c >= 1000);
    if (!fit) ctx.skip(`INCONCLUSIVE ${what}: ${shown}`);
  }
  expect(verdict.status, `${what} is judged PASS by judgeLimit: ${shown}`).toBe('PASS');
}
