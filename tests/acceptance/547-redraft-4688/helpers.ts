import { createHash } from 'node:crypto';
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
export const CORES = cpus().length;
export const PLANTED_LOAD = CORES + 64;
kernel.loadavg = (): number[] => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_RELEASE_DEBUG: process.env['CARGO_PROFILE_RELEASE_DEBUG'] ?? '0',
  ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const TAG = '#547.636c1d36';
export const BUILD_MS = 5_400_000;
export const TEST_MS = 5_400_000;

export const FLICKS = 705_600_000;
export const STEP_RATE = 30;
export const STEP_T = FLICKS / STEP_RATE;
export const STEPS = 72_000;
export const UNITS = 300;
export const SEEKS = 20;
export const SEEK_SEED = 547;
export const LIMIT_MS = 2_000;
export const KEYFRAME_STEPS = 10 * STEP_RATE;
export const CACHE_BUDGET = 512 * MIB;
export const RING_BUDGET = 64 * MIB;
export const EVERY = 60;
export const MEMORY_MIB = 8;
export const ITEM = 'match';
export const CONTROL = 'order';
export const PLANT = 'keyframes_held_in_ring';
const BURN = 400_000;
const CHUNK = 600;
const ORDER_EVERY = 1_800;
const STATE_AT = 65_536;
const RUN_FLOOR_MS = 250;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 800)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 800)}`).toBe(true);
  return v as JsonValue[];
}
function int(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isSafeInteger(v), `${what} is an integer, got ${show(v)}`).toBe(true);
  return v as number;
}

function cargo(args: string[]): string {
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV }, timeout: BUILD_MS }); // deadline: a hung cargo build fails instead of holding the suite
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status === 0) return '';
  const stderr = (run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n');
  return `cargo ${args.join(' ')} failed:\n${stderr.slice(-6000)}`;
}

let binDir = '';
let built: { bin: string; error: string } | undefined;
export function logicBin(): string {
  if (!built) {
    binDir = mkdtempSync(join(tmpdir(), 'deep-547r-bin-'));
    const bin = join(binDir, 'deep-logic');
    const error = cargo(['build', '--locked', '--release', '--bin', 'deep-logic']);
    if (error === '') copyFileSync(join(TARGET, 'release', 'deep-logic'), bin);
    built = { bin, error };
  }
  if (/cargo could not run/.test(built.error)) blocked(`${built.error}: this machine lacks the Rust toolchain`);
  expect(built.error, 'deep-logic builds (cargo build --locked --release --bin deep-logic)').toBe('');
  return built.bin;
}

export function prebuild(): void {
  beforeAll(() => { try { logicBin(); } catch (error) { console.log(`${TAG} build before the tests: ${String(error)}`); } }, BUILD_MS); // deadline: a cold release build of deep-logic takes many minutes; this turns a hung build into a failure
}

const children = new Set<number>();
const folders = new Set<string>();
afterAll(() => {
  for (const pid of children) { try { process.kill(pid, 'SIGKILL'); } catch { continue; } }
  children.clear();
  for (const f of folders) rmSync(f, { recursive: true, force: true });
  folders.clear();
  if (binDir) rmSync(binDir, { recursive: true, force: true });
  binDir = '';
  built = undefined;
});

const u32 = (n: number): number[] => { const out: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v); return out; };
function s64(n: bigint): number[] {
  const out: number[] = [];
  let v = BigInt.asIntN(64, n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0)) { out.push(b); return out; }
    out.push(b | 0x80);
  }
}
const name = (s: string): number[] => { const b = [...Buffer.from(s, 'utf8')]; return [...u32(b.length), ...b]; };
const vec = (items: number[][]): number[] => [...u32(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...u32(body.length), ...body];
const i32c = (n: number): number[] => [0x41, ...s64(BigInt(n))];
const i64c = (n: bigint): number[] => [0x42, ...s64(n)];
const get = (i: number): number[] => [0x20, ...u32(i)];
const set = (i: number): number[] => [0x21, ...u32(i)];
const tee = (i: number): number[] => [0x22, ...u32(i)];
const mem = (opcode: number, align: number, offset: number): number[] => [opcode, ...u32(align), ...u32(offset)];
const I32_LOAD = 0x28, F64_LOAD = 0x2b, I32_STORE = 0x36, I64_STORE = 0x37, F64_STORE = 0x39;
const BLOCK = [0x02, 0x40], LOOP = [0x03, 0x40], IF = [0x04, 0x40], END = 0x0b;
const BR = 0x0c, BR_IF = 0x0d, I32_GE_U = 0x4f, I32_ADD = 0x6a, I32_SUB = 0x6b, I32_SHL = 0x74;
const I64_ADD = 0x7c, I64_SUB = 0x7d, I64_MUL = 0x7e, I64_REM_U = 0x82, F64_ADD = 0xa0, I32_WRAP = 0xa7, I64_EXTEND_U = 0xad, F64_FROM_I64 = 0xb9;

interface Offsets { order: number; pos: number; hp: number }
const READS_AT = 0;
const WRITES_AT = 1024;

function stepBody(o: Offsets | null): number[] {
  if (!o) return [0x00, END];
  const order = READS_AT + o.order;
  const pos = WRITES_AT + o.pos;
  const hp = WRITES_AT + o.hp;
  const unit = (base: number, shift: number): number[] => [...i32c(base), ...get(1), ...i32c(shift), I32_SHL, I32_ADD];
  const code = [
    ...i32c(order), ...mem(I32_LOAD, 2, 0), ...IF,
    ...i32c(STATE_AT), ...i32c(order), ...mem(F64_LOAD, 3, 16), ...mem(F64_STORE, 3, 0),
    END,
    ...i32c(0), ...set(1),
    ...BLOCK, ...LOOP,
    ...get(1), ...i32c(UNITS), I32_GE_U, BR_IF, 1,
    ...unit(pos, 4), ...get(0), ...get(1), I64_EXTEND_U, I64_ADD, F64_FROM_I64, ...i32c(STATE_AT), ...mem(F64_LOAD, 3, 0), F64_ADD, ...mem(F64_STORE, 3, 0),
    ...unit(pos, 4), ...get(0), ...i64c(2n), I64_MUL, ...get(1), I64_EXTEND_U, I64_SUB, F64_FROM_I64, ...mem(F64_STORE, 3, 8),
    ...unit(hp, 2), ...get(0), ...i64c(7n), I64_MUL, ...get(1), I64_EXTEND_U, ...i64c(13n), I64_MUL, I64_ADD, ...i64c(100n), I64_REM_U, I32_WRAP, ...mem(I32_STORE, 2, 0),
    ...get(1), ...i32c(1), I32_ADD, ...set(1),
    BR, 0,
    END, END,
    ...get(0), ...set(3),
    ...i32c(BURN), ...set(2),
    ...LOOP,
    ...get(3), ...i64c(6364136223846793005n), I64_MUL, ...i64c(1442695040888963407n), I64_ADD, ...set(3),
    ...get(2), ...i32c(1), I32_SUB, ...tee(2), BR_IF, 0,
    END,
    ...i32c(STATE_AT + 8), ...get(3), ...mem(I64_STORE, 3, 0),
    END,
  ];
  return [...vec([[0x02, 0x7f], [0x01, 0x7e]]), ...code];
}

export interface Program { b64: string; sha: string }
function program(o: Offsets | null): Program {
  const pages = (MEMORY_MIB * MIB) / 65_536;
  const body = (b: number[]): number[] => [...u32(b.length), ...b];
  const bytes = [
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, ...u32(pages), ...u32(pages)]])),
    ...section(6, vec([[0x7f, 0x00, ...i32c(READS_AT), END], [0x7f, 0x00, ...i32c(WRITES_AT), END]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([0x00, END]), body(stepBody(o))])),
  ];
  const buf = Buffer.from(bytes);
  return { b64: buf.toString('base64'), sha: createHash('sha256').update(buf).digest('hex') };
}

function pieceOf(p: Program): JsonObject {
  return {
    seed: 547,
    controls: { [CONTROL]: { kind: 'slider' } },
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: p.sha, step_rate: STEP_RATE, reads: [CONTROL],
          writes: { pos: { type: 'vec2', count: UNITS, interpolate: 'linear' }, hp: { type: 'i32', count: UNITS, interpolate: 'hold' } },
          budget: { fuel: 10_000_000, memory: MEMORY_MIB },
          checkpoint: { every: EVERY, budget: RING_BUDGET },
        },
      },
    },
    assets: { [p.sha]: p.b64 },
  };
}
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function seededSeeks(): number[] {
  const g = rng(SEEK_SEED);
  const out: number[] = [];
  while (out.length < SEEKS) {
    const to = 1 + Math.floor(g() * (STEPS - 1));
    if (!out.includes(to)) out.push(to);
  }
  return out;
}

export function recordedTrack(): JsonObject[] {
  const g = rng(SEEK_SEED + 1);
  const out: JsonObject[] = [];
  for (let k = 0; k < STEPS; k += ORDER_EVERY) out.push({ t: k * STEP_T, seq: 0, control: CONTROL, value: Math.floor(g() * 101) - 50, writer: 'you', player: 1 });
  return out;
}

export interface Session { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }
export function session(planted: string[]): Session {
  const args = planted.flatMap((p) => ['--planted', p]);
  const child: ChildProcessWithoutNullStreams = spawn(logicBin(), args, { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  if (child.pid === undefined) throw Error('deep-logic did not start');
  const pid = child.pid;
  children.add(pid);
  let buffer = '';
  let stderr = '';
  const waiting: ((line: string) => void)[] = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buffer += d;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1); waiting.shift()?.(line); }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { stderr += d; if (stderr.length > 100_000) stderr = stderr.slice(-50_000); });
  child.stdin.on('error', () => {});
  const exited = new Promise<string>((res) => child.once('exit', (code) => res(JSON.stringify({ ok: false, code: 'exited', status: code, stderr: stderr.slice(-1500) }))));
  return {
    call: async (c) => {
      const got = new Promise<string>((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      const text = await Promise.race([got, exited]);
      let parsed: JsonValue;
      try { parsed = JSON.parse(text) as JsonValue; } catch { parsed = text; }
      return obj(parsed, `deep-logic ${args.join(' ')}'s reply to ${show(c, 160)}`);
    },
    stop: () => {
      children.delete(pid);
      if (child.exitCode === null) { try { process.kill(pid, 'SIGKILL'); } catch { return; } }
    },
  };
}

async function layout(s: Session): Promise<Offsets> {
  const reply = await s.call({ call: 'check', piece: pieceOf(program(null)) });
  expect(reply['ok'], `check admits the 300-unit match's declarations: ${show(reply)}`).toBe(true);
  const item = obj(obj(reply['items'], 'check.items')[ITEM], `check.items.${ITEM}`);
  const entries = arr(obj(item['layout'], 'the item\'s layout')['entries'], 'layout.entries').map((e, i) => obj(e, `layout.entries[${i}]`));
  const at = (region: string, n: string): number => {
    const e = entries.find((x) => x['region'] === region && x['name'] === n);
    expect(e, `the layout lays out ${region} ${n}: ${show(entries)}`).toBeDefined();
    return int(e!['offset'], `${region} ${n} offset`);
  };
  return { order: at('reads', CONTROL), pos: at('writes', 'pos'), hp: at('writes', 'hp') };
}

export interface Match { s: Session; id: string; cache: string; straight: Map<number, JsonValue>; seeks: number[] }

export async function recordMatch(planted: string[]): Promise<Match> {
  const s = session(planted);
  const cache = mkdtempSync(join(tmpdir(), 'deep-547r-cache-'));
  folders.add(cache);
  const offsets = await layout(s);
  const piece = pieceOf(program(offsets));
  const opened = await s.call({ call: 'open', piece, track: recordedTrack(), cache: { dir: cache, budget: CACHE_BUDGET } });
  expect(opened['ok'], `open starts the recorded match with a ${CACHE_BUDGET}-byte cache: ${show(opened)}`).toBe(true);
  const id = opened['session'] as string;
  expect(typeof id, `open names its session: ${show(opened)}`).toBe('string');
  const seeks = seededSeeks();
  const stops = new Set<number>(seeks);
  for (let k = CHUNK - 1; k < STEPS; k += CHUNK) stops.add(k);
  stops.add(STEPS - 1);
  const straight = new Map<number, JsonValue>();
  for (const to of [...stops].sort((a, b) => a - b)) {
    const r = await s.call({ call: 'step', session: id, to });
    expect(r['ok'], `the recorded match runs to step ${to}: ${show(r, 800)}`).toBe(true);
    expect(r['failed'], `no item of the match failed by step ${to}: ${show(r['failed'])}`).toEqual([]);
    if (seeks.includes(to)) straight.set(to, r['deep_hash'] ?? null);
  }
  return { s, id, cache, straight, seeks };
}

export function bytesUnder(dir: string): { bytes: number; files: number } {
  let bytes = 0;
  let files = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { const d = bytesUnder(p); bytes += d.bytes; files += d.files; } else { bytes += statSync(p).size; files += 1; }
  }
  return { bytes, files };
}

export interface Landed { n: number; to: number; from: number; ms: number; deep: JsonValue }
export async function seekOnce(m: Match, n: number): Promise<Landed> {
  const to = m.seeks[n]!;
  const t0 = performance.now();
  const r = await m.s.call({ call: 'seek', session: m.id, to });
  const ms = performance.now() - t0;
  expect(r['ok'], `seek ${n + 1} to step ${to} lands: ${show(r, 800)}`).toBe(true);
  return { n, to, from: int(r['from'], `seek ${n + 1}'s from`), ms, deep: r['deep_hash'] ?? null };
}

export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; runs: number[]; limit: number }
export interface Bench {
  fingerprint: () => JsonObject;
  judgeLimit: (o: unknown) => Judged;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  references: { model: string; chip: string; memoryBytes: number }[];
}
let benchModule: Bench | undefined;
export async function bench(): Promise<Bench> {
  if (!benchModule) benchModule = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
  return benchModule;
}

export function fitMachine(b: Bench, machine: JsonObject): string[] {
  const off: string[] = [];
  if (!b.references.some((r) => machine['model'] === r.model && machine['chip'] === r.chip && machine['memoryBytes'] === r.memoryBytes)) off.push(`not a reference Mac: ${show(machine)}`);
  if (machine['power'] !== 'ac') off.push(`power is ${show(machine['power'])}`);
  if (machine['lowPowerMode'] !== false) off.push(`Low Power Mode is ${show(machine['lowPowerMode'])}`);
  if (machine['thermalState'] !== 'nominal') off.push(`thermal state is ${show(machine['thermalState'])}`);
  if (!machine['macosBuild']) off.push('the macOS build is missing');
  return off;
}

export interface Reading { n: number; to: number; from: number; each: number; verdict: Judged; idle: (number | null)[]; loads: { start: number; end: number }[]; idleOk: boolean }
export async function reading(m: Match, warm: Landed, machine: JsonObject): Promise<Reading> {
  const b = await bench();
  const each = Math.min(100, Math.max(1, Math.ceil(RUN_FLOOR_MS / Math.max(warm.ms, 1))));
  const runs: number[] = [];
  const idle: (number | null)[] = [];
  const loads: { start: number; end: number }[] = [];
  for (let r = 0; r < 5; r++) {
    const start = kernel.loadavg()[0]!;
    const mark = b.idleMark();
    const t0 = performance.now();
    for (let j = 0; j < each; j++) {
      const reply = await m.s.call({ call: 'seek', session: m.id, to: warm.to });
      expect(reply['ok'], `seek ${warm.n + 1} to step ${warm.to} lands in run ${r + 1}: ${show(reply, 800)}`).toBe(true);
    }
    runs.push((performance.now() - t0) / each);
    idle.push(b.idleSince(mark));
    loads.push({ start, end: kernel.loadavg()[0]! });
  }
  const verdict = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  return { n: warm.n, to: warm.to, from: warm.from, each, verdict, idle, loads, idleOk: idle.every((x) => typeof x === 'number' && x >= 1000) };
}

export const seekName = (r: { n: number; to: number; from: number }): string => `seek ${r.n + 1} of ${SEEKS} (to step ${r.to}, restored from step ${r.from})`;
export const readingText = (r: Reading): string =>
  `${seekName(r)}: ${r.verdict.status}, runs ${r.verdict.runs.map((x) => x.toFixed(1)).join(', ')} ms (each the mean of ${r.each} seeks), idle ${show(r.idle)}, loads ${show(r.loads)}${r.verdict.reason ? `: ${r.verdict.reason}` : ''}`;
