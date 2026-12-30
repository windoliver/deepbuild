import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;
const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 600_000;
const RUN_TIMEOUT = 300_000;

const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const atStep = (k: number): number => Math.round(k * STEP);
export const stepOf = (t: number): number => Math.floor(t / STEP + 1e-9);
export const BETWEEN_FRAMES = Math.round(0.37 * STEP);

const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function criterion(tag: string, text: string): string {
  const id = `#301.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== tag) throw Error(`the criterion this file quotes hashes to ${id}, not ${tag}`);
  return tag;
}

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
function redact(text: string): string {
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
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
}

type Binary = 'deep-show' | 'deep-input';
let binsDir = '';
const built = new Map<Binary, { bin: string; error: string }>();
function cargo(args: string[], cwd: string): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|was not used|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`);
  return '';
}
function build(name: Binary): { bin: string; error: string } {
  const made = built.get(name);
  if (made) return made;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-301-bins-'));
  const bin = join(binsDir, name);
  const error = cargo(['build', '--locked', '--bin', name], REPO);
  if (error === '') copyFileSync(join(TARGET, 'debug', name), bin);
  const done = { bin, error };
  built.set(name, done);
  return done;
}
export function prebuild(name: Binary): void {
  beforeAll(() => { build(name); }, BUILD_TIMEOUT);
}
function binOf(name: Binary): string {
  const out = build(name);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `${name} builds on this host: cargo build --locked --bin ${name}`).toBe('');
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
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-301-')); made.push(d); return d; };
}

export const SESSION = 'sess-301';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-301', name: 'Test agent: input goes elsewhere', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const WINDOW: [number, number] = [1512, 982];
export const DOC = '01JB3010000000000000000001';
type Rect = [number, number, number, number];
const P1: Rect = [0, 0, 480, 240];
const P2: Rect = [480, 0, 320, 240];
export const IN_P1: [number, number] = [240, 120];
export const IN_P2: [number, number] = [640, 120];
const CARD: JsonObject = { ask: 'ask:01JB301A0000000000000001', question: 'Apply the migration to the staging database?', options: [{ id: 'yes', label: 'Apply' }, { id: 'no', label: 'Not now' }], size: [420, 220] };

interface ScenarioOptions { hz?: number; planted?: string; cardAt?: number }
export function scenario(evidence: string, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  const hz = o.hz ?? 60;
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: { lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 },
    displays: [{ uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B301', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: hz, next_vsync: FLICKS / hz, color_space: 'p3' }],
    window: WINDOW,
    panels: { p1: { rect: P1 }, p2: { rect: P2 } },
    docs: { [DOC]: { panel: 'p1' } },
    ...(o.cardAt !== undefined ? { card: { ...CARD, at: o.cardAt } } : {}),
    ...(o.planted ? { planted: o.planted } : {}),
    calls,
  };
}

interface Answer { status: number | null; signal: string | null; line: JsonValue; stdout: string; stderr: string }
function answerShow(args: string[], sc: JsonObject, what: string): Answer {
  const r = spawnSync(binOf('deep-show'), args, { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show ${args.join(' ')} did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  const stdout = r.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '');
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = String(line); }
  return { status: r.status, signal: r.signal, line, stdout: redact(stdout.slice(0, 800)), stderr: redact((r.stderr ?? '').slice(-1500)) };
}
export function runShow(sc: JsonObject, what: string): JsonObject[] {
  const a = answerShow(['run'], sc, what);
  expect(a.status, `${what}: deep-show run exits 0 (${a.signal ?? 'no signal'}); stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(0);
  const out = obj(a.line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true); it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export function sealRefusalOf(planted: string, what: string): JsonObject {
  const a = answerShow(['run', '--planted', planted], { evidence: tmpdir(), calls: [{ call: 'registry' }] }, what);
  expect(a.status, `${what}: the startup exits 2 with the seal's refusal; stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(2);
  const raw = obj(a.line, `${what}: the refusal`);
  expect([raw['ok'], raw['code']], `${what}: the line is the seal's refusal: ${show(raw)}`).toEqual([false, 'seal_refused']);
  return raw;
}

const KEY_NAMES: Record<string, string> = { KeyF: 'f' };
export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  constructor(private readonly shift = 0) {}
  private add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, Math.round(at));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  present(document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] }, 1); }
  call(c: JsonObject, step: number): number { return this.add(c, atStep(step) + this.shift); }
  next(c: JsonObject): number { return this.add(c, this.last + 1); }
  input(event: JsonObject, step: number, panel = 'p1'): number { return this.call({ call: 'input', panel, event }, step); }
  key(code: string, phase: 'down' | 'up', step: number, panel = 'p1'): number { return this.input({ type: 'key', code, key: KEY_NAMES[code] ?? code, phase }, step, panel); }
  click(pos: readonly number[], step: number, panel = 'p1'): number {
    const i = this.input({ type: 'down', pos: [...pos], button: 'primary' }, step, panel);
    this.input({ type: 'up', pos: [...pos], button: 'primary' }, step, panel);
    return i;
  }
  pressCard(phase: 'down' | 'up', step: number): number {
    const i = this.call({ call: 'press', phase, option: 'yes', source: 'hid' }, step);
    this.calls[i]!['t'] = this.last;
    return i;
  }
}

export function presented(reply: JsonObject, what: string): void {
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i): i is JsonObject => isObject(i) && i['severity'] === 'error');
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Entry { control: string; t: number; step: number; value: JsonValue; samples: { t: number; value: JsonValue }[]; serial: number | null }
export function entriesOf(list: JsonValue | undefined, what: string): Entry[] {
  return arr(list, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const t = num(o['t'], `${what}[${i}].t`);
    const samples = (Array.isArray(o['samples']) ? o['samples'] : []).map((s, k) => {
      const sample = obj(s, `${what}[${i}].samples[${k}]`);
      return { t: num(sample['t'], `${what}[${i}].samples[${k}].t`), value: sample['value'] ?? null };
    });
    return { control: String(o['control'] ?? ''), t, step: stepOf(t), value: o['value'] ?? null, samples, serial: typeof o['serial'] === 'number' ? o['serial'] : null };
  });
}
export const named = (e: Entry): string => `the entry {control: ${e.control}, step ${e.step}, t ${e.t}, value ${show(e.value, 200)}, serial ${e.serial ?? 'none'}}`;
export const listed = (list: Entry[]): string => list.map(named).join('; ') || 'none';
interface Held { hash: string; entries: Entry[] }
export function trackOf(reply: JsonObject, what: string): Held {
  expect(reply['code'], `${what}: the track call answers: ${show(reply, 600)}`).toBeUndefined();
  return { hash: str(reply['hash'], `${what}: hash`), entries: entriesOf(reply['track'], `${what}: track`) };
}

export const isPress = (e: Entry, action: number): boolean => same(e.value, { action, repeat: 0 });
export const isRelease = (e: Entry, action: number): boolean => same(e.value, { release: action });
export const isLockEnd = (e: Entry): boolean => isObject(e.value) && 'lock_end' in e.value;
export const serialOf = (reply: JsonObject, what: string): number => num(reply['serial'], `${what}: serial`);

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
export function valueAt(steps: LogicStep[], k: number, name: string, i = 0): number | undefined {
  return steps.find((s) => s.step === k)?.arrays[`rules.${name}`]?.[i];
}

export function playInput(line: JsonObject, what: string): JsonObject {
  const r = spawnSync(binOf('deep-input'), ['input'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  return obj(JSON.parse(r.stdout ?? '') as JsonValue, `${what}: the answer`);
}
