import { createHash } from 'node:crypto';
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const TAG = '#546.a6787aef';
export const BUILD_MS = 5_400_000;
export const TEST_MS = 5_400_000;

export const FLICKS = 705_600_000;
export const STEP_RATE = 30;
export const STEP_30 = FLICKS / STEP_RATE;
export const UNITS = 600;
export const FUEL_CAP = 10_000_000;
export const FRAME_CPU_MS = 4;
export const ITEM = 'units';
export const POS = `${ITEM}.pos`;
export const HP = `${ITEM}.hp`;
export const ARRAYS = [POS, HP] as const;
export const SPAN_S = 5;
export const FRAMES = 240;
export const LAST_STEP = Math.floor((FRAMES * FLICKS) / 60 / STEP_30);
const BURN = 200_000;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 800)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 800)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v)}`).toBe(true);
  return v as number;
}
export function int(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isSafeInteger(v), `${what} is an integer, got ${show(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 800)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status === 0) return '';
  const stderr = (run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n');
  return `cargo ${args.join(' ')} failed:\n${stderr.slice(-6000)}`;
}

let binsDir = '';
const dirOfBins = (): string => { if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-546p-bins-')); return binsDir; };
const built = new Map<string, { bin: string; error: string }>();
function binOf(name: 'deep-logic' | 'deep-show', release: boolean): string {
  const key = `${name}${release ? '-release' : ''}`;
  let b = built.get(key);
  if (!b) {
    const bin = join(dirOfBins(), exe(key));
    const error = cargo(['build', '--locked', ...(release ? ['--release'] : []), '--bin', name], REPO);
    if (error === '') copyFileSync(join(TARGET, release ? 'release' : 'debug', exe(name)), bin);
    b = { bin, error };
    built.set(key, b);
  }
  if (/cargo could not run/.test(b.error)) blocked(`${b.error}: this machine lacks the Rust toolchain`);
  expect(b.error, `${name} builds on this host (cargo build --locked${release ? ' --release' : ''} --bin ${name})`).toBe('');
  return b.bin;
}
export const logicBin = (release = false): string => binOf('deep-logic', release);
export const showBin = (): string => binOf('deep-show', false);

const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-546p-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const error = cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, { CARGO_TARGET_DIR: WAT_TARGET });
  if (error) blocked(`the WebAssembly text assembler (tests/acceptance/544/wat) didn't build: ${error}`);
  watBin = join(WAT_TARGET, 'debug', exe('acceptance-544-wat'));
  return watBin;
}
export interface Program { bytes: Buffer; b64: string; sha: string }
function assemble(name: string, text: string): Program {
  const dir = mkdtempSync(join(tmpdir(), 'deep-546p-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${(run.stderr ?? '').slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    return { bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function prebuild(fn: () => void): void {
  // deadline: a cold cargo build of deep-logic or deep-show takes many minutes; this only turns a hung build into a failure
  beforeAll(() => { try { fn(); } catch (error) { console.log(`${TAG} build before the tests: ${String(error)}`); } }, BUILD_MS);
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export type Planted = 'pipeline_draws_before_step_ends';

function startSync(bin: string, args: string[], calls: JsonObject[]): JsonObject[] {
  const input = `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`;
  // deadline: turns a hung deep-logic into a failure, never a pass
  const run = spawnSync(bin, args, { cwd: REPO, input, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TEST_MS, killSignal: 'SIGKILL' });
  expect(run.error, `${bin} ${args.join(' ')} ran within its deadline: ${String(run.error)}`).toBeUndefined();
  expect(run.status, `${bin} ${args.join(' ')} exits 0; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${bin} reply ${i}`));
}
export function logic(calls: JsonObject[], bin = logicBin()): JsonObject[] {
  const replies = startSync(bin, [], calls);
  expect(replies.length, `deep-logic answers each of its ${calls.length} calls`).toBe(calls.length);
  return replies;
}

export interface Live { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }
export function live(bin: string, planted: Planted[] = []): Live {
  const args = planted.flatMap((p) => ['--planted', p]);
  const child: ChildProcessWithoutNullStreams = spawn(bin, args, { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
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
  if (child.pid === undefined) throw Error('deep-logic did not start');
  const pid = child.pid;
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
    stop: () => { if (child.exitCode === null) { try { process.kill(pid, 'SIGKILL'); } catch { return; } } },
  };
}

const HEAD = `
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param $seed i64))`;
const probe = (): Program => assemble('probe', `(module ${HEAD}\n  (func (export "step") (param $k i64)))`);

function unitsProgram(posAt: number, hpAt: number): Program {
  return assemble('units', `(module ${HEAD}
  (func (export "step") (param $k i64) (local $n i32) (local $i i32) (local $acc i64)
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $n) (i32.const ${UNITS})))
        (f64.store (i32.add (i32.const ${1024 + posAt}) (i32.shl (local.get $n) (i32.const 4)))
          (f64.convert_i64_s (i64.add (local.get $k) (i64.extend_i32_u (local.get $n)))))
        (f64.store offset=8 (i32.add (i32.const ${1024 + posAt}) (i32.shl (local.get $n) (i32.const 4)))
          (f64.convert_i64_s (i64.sub (i64.mul (local.get $k) (i64.const 2)) (i64.extend_i32_u (local.get $n)))))
        (i32.store (i32.add (i32.const ${1024 + hpAt}) (i32.shl (local.get $n) (i32.const 2)))
          (i32.wrap_i64 (i64.rem_u
            (i64.add (i64.mul (local.get $k) (i64.const 7)) (i64.mul (i64.extend_i32_u (local.get $n)) (i64.const 13)))
            (i64.const 100))))
        (local.set $n (i32.add (local.get $n) (i32.const 1)))
        (br $each)))
    (local.set $acc (local.get $k))
    (local.set $i (i32.const ${BURN}))
    (loop $burn
      (local.set $acc (i64.add (i64.mul (local.get $acc) (i64.const 6364136223846793005)) (i64.const 1442695040888963407)))
      (br_if $burn (local.tee $i (i32.sub (local.get $i) (i32.const 1)))))
    (i64.store (i32.const 512) (local.get $acc))))`);
}

export const posAt = (k: number, n: number): [number, number] => [k + n, 2 * k - n];
export const hpAt = (k: number, n: number): number => (k * 7 + n * 13) % 100;

const WRITES: JsonObject = {
  pos: { type: 'vec2', count: UNITS, interpolate: 'linear' },
  hp: { type: 'i32', count: UNITS, interpolate: 'hold' },
};
function pieceOf(program: Program, cls: string): JsonObject {
  return {
    seed: 546,
    class: cls,
    items: { [ITEM]: { kind: 'logic@1', params: { program: program.sha, step_rate: STEP_RATE, writes: WRITES, budget: { fuel: FUEL_CAP } } } },
    assets: { [program.sha]: program.b64 },
  };
}

let program: Program | undefined;
export function unitsPiece(cls = 'figure', bin = logicBin()): JsonObject {
  if (!program) {
    const [reply] = logic([{ call: 'check', piece: pieceOf(probe(), cls) }], bin);
    expect(reply!['ok'], `check admits the 600-unit item's declarations: ${show(reply)}`).toBe(true);
    const layout = obj(obj(obj(reply!['items'], 'check.items')[ITEM], `check.items.${ITEM}`)['layout'], 'the item\'s layout');
    const entries = arr(layout['entries'], 'layout.entries').map((e, i) => obj(e, `layout.entries[${i}]`));
    const at = (name: string, stride: number): number => {
      const e = entries.find((x) => x['region'] === 'writes' && x['name'] === name);
      expect(e, `the layout lays out the write ${name}: ${show(entries)}`).toBeDefined();
      expect(int(e!['size'], `${name}.size`), `the write ${name} holds ${UNITS} elements of ${stride} bytes`).toBe(UNITS * stride);
      return int(e!['offset'], `${name}.offset`);
    };
    program = unitsProgram(at('pos', 16), at('hp', 4));
  }
  return pieceOf(program, cls);
}

export function pipelinedByCheck(p: JsonObject, bin = logicBin()): JsonValue | undefined {
  const [reply] = logic([{ call: 'check', piece: p }], bin);
  expect(reply!['ok'], `check admits the 600-unit item: ${show(reply)}`).toBe(true);
  return obj(obj(reply!['items'], 'check.items')[ITEM], `check.items.${ITEM}`)['pipelined'];
}

export interface Frame { frame: number; t: number; evalNs: number; deep: JsonValue | undefined; draws: JsonObject; drawn: JsonObject }
export async function play(l: Live, p: JsonObject, frames = FRAMES): Promise<Frame[]> {
  const v = await l.call({ call: 'view', piece: p, track: [], span: SPAN_S });
  expect(v['ok'], `view opens the 600-unit item: ${show(v)}`).toBe(true);
  const session = str(v['session'], 'view.session');
  const out: Frame[] = [];
  for (let n = 1; n <= frames; n++) {
    const r = await l.call({ call: 'frame', session, play: true });
    expect(r['ok'], `frame ${n} ran: ${show(r, 800)}`).toBe(true);
    out.push({
      frame: int(r['frame'], `frame ${n}.frame`), t: int(r['t'], `frame ${n}.t`), evalNs: num(r['eval_ns'], `frame ${n}.eval_ns`),
      deep: r['deep_hash'], draws: obj(r['draws'], `frame ${n}.draws`), drawn: isObject(r['drawn']) ? r['drawn'] : {},
    });
  }
  return out;
}

export async function inlineHashes(l: Live, p: JsonObject, last: number): Promise<JsonValue[]> {
  const o = await l.call({ call: 'open', piece: p, track: [] });
  expect(o['ok'], `open starts an inline session of the 600-unit item: ${show(o)}`).toBe(true);
  const session = str(o['session'], 'open.session');
  const out: JsonValue[] = [];
  for (let k = 0; k <= last; k++) {
    const r = await l.call({ call: 'step', session, to: k });
    expect(r['ok'], `the inline session runs step ${k}: ${show(r, 800)}`).toBe(true);
    out.push(obj(r['deep_hash'], `step ${k}.deep_hash`));
  }
  return out;
}

export const dueOf = (t: number): number => Math.floor(t / STEP_30);

const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
function drawsRight(name: string, got: JsonValue | undefined, t: number): boolean {
  if (!Array.isArray(got) || got.length !== UNITS) return false;
  const k = dueOf(t);
  const alpha = (t - k * STEP_30) / STEP_30;
  return got.every((v, n) => {
    if (name === HP) return v === hpAt(k, n);
    if (k === 0) return true;
    if (!Array.isArray(v) || v.length !== 2) return false;
    const from = posAt(k - 1, n);
    const to = posAt(k, n);
    return [0, 1].every((i) => typeof v[i] === 'number' && close(v[i] as number, from[i]! + alpha * (to[i]! - from[i]!)));
  });
}

export interface WrongDraw { frame: number; t: number; step: number; arrays: string[] }
export function firstWrongDraw(frames: readonly Frame[]): WrongDraw | null {
  for (const f of frames) {
    const arrays = ARRAYS.filter((name) => !drawsRight(name, f.draws[name], f.t));
    if (arrays.length) return { frame: f.frame, t: f.t, step: dueOf(f.t), arrays };
  }
  return null;
}
export const wrongText = (w: WrongDraw | null): string =>
  (w ? `frame ${w.frame} (t ${w.t} flicks, step ${w.step} due) drew ${w.arrays.join(' and ')} other than step ${w.step} left them` : 'every frame drew what its due step left');

export function stepCeilings(): JsonObject {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-546p-ev-'));
  try {
    const input = `${JSON.stringify({ evidence, calls: [{ call: 'deep_kinds', op: 'step_ceilings' }] })}\n`;
    // deadline: turns a hung deep-show run into a failure, never a pass
    const r = spawnSync(showBin(), ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: TEST_MS, killSignal: 'SIGKILL' });
    expect(r.error, `deep-show run finished within its deadline: ${String(r.error)}`).toBeUndefined();
    expect(r.status, `deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
    const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    expect(lines.length, `deep-show run answers in one line: ${(r.stdout ?? '').slice(0, 1500)}`).toBe(1);
    const out = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-show run\'s answer');
    const replies = arr(out['replies'], 'deep-show run\'s replies');
    const reply = obj(replies[0], 'deep_kinds op step_ceilings');
    return obj(reply['step_ceilings'], `deep_kinds' step_ceilings: ${show(reply)}`);
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; runs: number[]; limit: number }
export interface Bench { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => Judged }
export async function bench(): Promise<Bench> {
  return (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
}
export const load = (): number => loadavg()[0] ?? Number.NaN;
export const cores = (): number => availableParallelism();
