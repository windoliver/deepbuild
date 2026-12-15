import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;
export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 900_000;
const RUN_TIMEOUT = 300_000;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const atStep = (k: number): number => Math.round(k * STEP);
export const atSeconds = (s: number): number => Math.round(s * FLICKS);

export const ID = {
  1: '#302.5b2a3e83',
  2: '#302.d6708cd3',
  3: '#302.e0635874',
  4: '#302.127bdd18',
  5: '#302.a292a2b4',
  6: '#302.40b78728',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#302.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== ID[n]) throw Error(`criterion ${n} as this file quotes it hashes to ${id}; the issue's criterion ${n} is ${ID[n]}`);
  return `AC${n} ${id}`;
}

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
export function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
const canon = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
};
export const show = (v: unknown, limit = 1500): string => redact(JSON.stringify(canon(v))?.slice(0, limit) ?? 'undefined');
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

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
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 300)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function caught(failures: readonly string[], wanted: RegExp, what: string): void {
  expect(failures.length > 0 && failures.some((f) => wanted.test(f)), `${what}: the judge fails it with a failure matching ${wanted}; its failures: ${failures.slice(0, 12).join(' | ') || 'none'}`).toBe(true);
}
export const word = (w: string): RegExp => new RegExp(`(?<![A-Za-z0-9_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`);
export const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(6).replace(/0+$/, '').replace(/\.$/, ''));
export const load = (): number => loadavg()[0]!;

export type Build = 'deep-show' | 'deep-input';
function cargo(args: string[]): string {
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|was not used|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`);
  return '';
}
const executable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
let binsDir = '';
const built = new Map<Build, { bin: string; error: string }>();
function build(b: Build): { bin: string; error: string } {
  const known = built.get(b);
  if (known) return known;
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) {
    const bin = join(resolve(supplied), b);
    const out = { bin, error: executable(bin) ? '' : `DEEP_BIN_DIR holds no ${b} to run` };
    built.set(b, out);
    return out;
  }
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-302-bins-'));
  const bin = join(binsDir, b);
  const error = cargo(['build', '--locked', '--bin', b]);
  if (error === '') copyFileSync(join(TARGET, 'debug', b), bin);
  const out = { bin, error };
  built.set(b, out);
  return out;
}
export function prebuild(...names: Build[]): void {
  beforeAll(() => { for (const n of names) build(n); }, BUILD_TIMEOUT);
}
export function binOf(b: Build): string {
  const out = build(b);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `${b} builds on this host, or DEEP_BIN_DIR holds it: cargo build --locked --bin ${b}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-302-')); made.push(d); return d; };
}

export const SESSION = 'sess-302';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-302', name: 'Test agent: fine aim', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
export const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
export const WINDOW: [number, number] = [1512, 982];
export const VIEW: [number, number] = [480, 240];
export const CENTRE: [number, number] = [240, 120];
export const DOC = (n: number): string => `01JB302D${String(n).padStart(18, '0')}`;

export function scenario(evidence: string, doc: string, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: { lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 },
    displays: [{ uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B302', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' }],
    window: WINDOW, panels: { p1: { rect: [0, 0, VIEW[0], VIEW[1]] } }, docs: { [doc]: { panel: 'p1' } },
    ...(planted ? { planted } : {}),
    calls,
  };
}

interface Answer { status: number | null; signal: string | null; line: JsonValue; stdout: string; stderr: string }
function answerShow(sc: JsonObject, what: string): Answer {
  const r = spawnSync(binOf('deep-show'), ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  const stdout = r.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '');
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = String(line); }
  return { status: r.status, signal: r.signal, line, stdout: redact(stdout.slice(0, 800)), stderr: redact((r.stderr ?? '').slice(-1500)) };
}
export function runShow(sc: JsonObject, what: string, needs = ''): JsonObject[] {
  const a = answerShow(sc, what);
  expect(a.status, `${what}: deep-show run exits 0 (${a.signal ?? 'no signal'}); stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(0);
  const out = obj(a.line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true)${needs ? `, which ${needs}` : ''}; it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  private add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, Math.round(at));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  get now(): number { return this.last; }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1); }
  input(event: JsonObject, at: number): number { return this.add({ call: 'input', panel: 'p1', event }, at); }
  stick(value: [number, number], at: number): number { return this.input({ type: 'pad', stick: 'left', value }, at); }
  click(pos: readonly number[], at: number): number {
    const i = this.input({ type: 'down', pos: [...pos], button: 'primary' }, at);
    this.input({ type: 'up', pos: [...pos], button: 'primary' }, at + 1);
    return i;
  }
  motion(m: Motion, at: number, unaccelerated: boolean): number {
    return this.input({ type: 'motion', delta: m.after, ...(unaccelerated ? { unaccelerated: m.before } : {}) }, at);
  }
  track(doc: string, at = this.last + 1): number { return this.add({ call: 'track', doc }, at); }
  logic(doc: string, steps: number): number { return this.add({ call: 'logic', doc, steps }, this.last + 1); }
}

export function presented(reply: JsonObject, what: string): void {
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i): i is JsonObject => isObject(i) && i['severity'] === 'error');
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Entry { control: string; t: number; step: number; value: JsonValue; writer: string; serial: number | null }
export function entriesOf(list: JsonValue | undefined, what: string): Entry[] {
  return arr(list, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const t = num(o['t'], `${what}[${i}].t`);
    return { control: String(o['control'] ?? ''), t, step: t / STEP, value: o['value'] ?? null, writer: String(o['writer'] ?? ''), serial: typeof o['serial'] === 'number' ? o['serial'] : null };
  });
}
export const stepText = (s: number): string => (Number.isInteger(s) ? String(s) : s.toFixed(3));
export const named = (e: Entry): string => `the entry {control: ${e.control}, step ${stepText(e.step)}, value ${show(e.value, 200)}}`;
export const listed = (list: Entry[]): string => list.map(named).join('; ') || 'none';
export const yours = (e: Entry): boolean => e.writer === 'you' && e.serial !== null && Number.isInteger(e.serial) && e.serial > 0;
export const isStick = (e: Entry): boolean => isObject(e.value) && typeof e.value['stick'] === 'string';
export const isLook = (e: Entry): boolean => isObject(e.value) && typeof e.value['dx'] === 'number';
export const stickValue = (x: number, y: number): JsonObject => ({ stick: 'left', x, y });
export const lookValue = (dx: number, dy: number, raw: boolean): JsonObject => ({ dx, dy, raw });

export interface Held { hash: string; entries: Entry[]; raw: JsonObject[] }
export function trackOf(reply: JsonObject, what: string): Held {
  expect(reply['code'], `${what}: the track call answers: ${show(reply, 600)}`).toBeUndefined();
  const raw = arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`));
  return { hash: str(reply['hash'], `${what}: hash`), entries: entriesOf(raw, `${what}: track`), raw };
}

export interface LogicStep { step: number; arrays: Record<string, number[]> }
export function logicOf(reply: JsonObject, what: string): LogicStep[] {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  return arr(reply['steps'], `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    const flat = (v: JsonValue): number[] => (Array.isArray(v) ? v.flat(3) : [v]).filter((x): x is number => typeof x === 'number');
    return { step: num(o['step'], `${what}: steps[${i}].step`), arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, flat(v)])) };
  });
}
export function readingFailures(steps: LogicStep[], from: number, want: number[], what: string): string[] {
  const reading = steps.filter((st) => (st.arrays['rules.count']?.[0] ?? 0) !== 0);
  const out: string[] = [];
  const outside = reading.filter((st) => st.step < from || st.step > from + 2);
  if (outside.length) out.push(`${what}: steps ${outside.map((st) => st.step).join(', ')} read an entry of moves, outside steps ${from} to ${from + 2}`);
  if (reading.length !== 1) { out.push(`${what}: ${reading.length} steps read an entry of moves (${reading.map((st) => st.step).join(', ') || 'none'}), want one`); return out; }
  const got = reading[0]!.arrays['rules.read'] ?? [];
  if (!same(got, want)) out.push(`${what}: step ${reading[0]!.step} reads the entry's 16 B as [${got.join(', ')}], want [${want.join(', ')}]`);
  return out;
}

export interface InputRun { fps: number; hash: string; track: Entry[]; raw: JsonValue[] }
export function runInput(doc: JsonObject, rates: number[], ops: JsonObject[], what: string, planted?: string): InputRun[] {
  const lines = rates.map((f) => ({ doc, viewport: [...VIEW], fps: [f, 1], ...(planted ? { planted } : {}), ops }));
  const r = spawnSync(binOf('deep-input'), ['input'], { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-input input did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer per session`).toBe(lines.length);
  return out.map((l, i) => {
    let parsed: JsonValue;
    try { parsed = JSON.parse(l) as JsonValue; } catch { parsed = l; }
    const a = obj(parsed, `${what} at ${rates[i]} frames a second: the answer`);
    expect(a['ok'], `${what} at ${rates[i]} frames a second: deep-input plays the session (ok: true)${planted ? `, which knows the planted program ${planted} (README: Wrong programs)` : ''}; it answered ${show(a, 800)}`).toBe(true);
    const raw = arr(a['track'], `${what} at ${rates[i]} frames a second: track`);
    return { fps: rates[i]!, hash: str(a['hash'], `${what} at ${rates[i]} frames a second: hash`), track: entriesOf(raw, `${what} at ${rates[i]} frames a second: track`), raw };
  });
}
export const padOp = (value: [number, number], t: number): JsonObject => ({ op: 'pad', stick: 'left', value, t });
export const lookOp = (m: Motion, t: number, unaccelerated: boolean): JsonObject => ({ op: 'look', delta: m.after, ...(unaccelerated ? { unaccelerated: m.before } : {}), t });
export const advanceOp = (t: number): JsonObject => ({ op: 'advance', t });

export interface Motion { before: [number, number]; after: [number, number] }
export const sixteenths = (px: number): number => Math.round(px * 16);
export const summed = (list: Motion[], side: 'before' | 'after'): [number, number] => [0, 1].map((i) => list.reduce((a, m) => a + sixteenths(m[side][i]!), 0)) as [number, number];

interface Bench { validateBudgets: (current: unknown, base: unknown) => void; references: { model: string }[] }
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
export async function validateBudgets(current: JsonObject, base: JsonObject): Promise<void> { (await bench()).validateBudgets(current, base); }
export async function referenceModels(): Promise<string[]> { return (await bench()).references.map((r) => r.model); }
