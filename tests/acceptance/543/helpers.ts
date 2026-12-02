import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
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
export const TIMEOUT = 600_000;
const RUN_TIMEOUT = 300_000;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const MS = FLICKS / 1000;
export const atStep = (k: number): number => Math.round(k * STEP);
export const atSeconds = (s: number): number => Math.round(s * FLICKS);

export const ID = {
  1: '#543.21a4f8a2',
  2: '#543.a50a59a6',
  3: '#543.0c2a96d4',
  4: '#543.b5de2937',
  5: '#543.b63c2d1d',
  6: '#543.9e3ef31a',
  7: '#543.f5ff3dd2',
  8: '#543.923cb7c0',
  9: '#543.bb7eda16',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#543.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== ID[n]) throw Error(`criterion ${n} as this file quotes it hashes to ${id}; the issue's criterion ${n} is ${ID[n]}`);
  return `AC${n} ${id}`;
}

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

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
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 300)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export const word = (w: string): RegExp => new RegExp(`(?<![A-Za-z0-9_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`);
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
}
export const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(6).replace(/0+$/, '').replace(/\.$/, ''));
export const pt = (p: readonly number[]): string => `(${p.map(fmt).join(', ')})`;

export type Build = 'deep-show' | 'deep-input' | 'no-logic' | 'no-logic-reads';
export const LEAVE_OUT_LOGIC = 'test-leave-out-logic';
export const PLANTED_ACTIONS_FEATURE = 'test-actions-reads-logic-array';
const FEATURES: Record<Build, string[]> = { 'deep-show': [], 'deep-input': [], 'no-logic': [LEAVE_OUT_LOGIC], 'no-logic-reads': [LEAVE_OUT_LOGIC, PLANTED_ACTIONS_FEATURE] };
const binName = (b: Build): string => (b === 'deep-input' ? 'deep-input' : 'deep-show');
export function declared(feature: string): boolean {
  const manifest = readFileSync(join(REPO, 'crates', 'deep-show', 'Cargo.toml'), 'utf8');
  return new RegExp(`^${feature.replace(/-/g, '\\-')}\\s*=`, 'm').test(manifest);
}
const buildArgs = (b: Build, release: boolean): string[] =>
  ['build', '--locked', ...(release ? ['--release'] : []), '--bin', binName(b), ...(FEATURES[b].length ? ['--features', FEATURES[b].join(',')] : [])];
export const buildCommand = (b: Build, release = false): string => `cargo ${buildArgs(b, release).join(' ')}`;
function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|was not used|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`);
  return '';
}
let binsDir = '';
const built = new Map<string, { bin: string; error: string }>();
function build(b: Build, release = false): { bin: string; error: string } {
  const tag = `${b}${release ? '-release' : ''}`;
  const known = built.get(tag);
  if (known) return known;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-543-bins-'));
  const bin = join(binsDir, `${binName(b)}-${tag}`);
  const missing = FEATURES[b].filter((f) => !declared(f));
  const error = missing.length
    ? `deep-show declares no cargo feature ${missing.join(', ')} (README: Planted programs), so \`${buildCommand(b, release)}\` can't build`
    : cargo(buildArgs(b, release), REPO, {});
  if (error === '') copyFileSync(join(TARGET, release ? 'release' : 'debug', binName(b)), bin);
  const out = { bin, error };
  built.set(tag, out);
  return out;
}
export function prebuild(...names: Build[]): void {
  beforeAll(() => { for (const n of names) build(n); }, BUILD_TIMEOUT);
}
export function binOf(b: Build, release = false): string {
  const out = build(b, release);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `${binName(b)} (${b}${release ? ', release' : ''}) builds on this host: ${buildCommand(b, release)}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-543-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const copy = mkdtempSync(join(tmpdir(), 'deep-543-assembler-'));
  try {
    mkdirSync(join(copy, 'src'));
    copyFileSync(join(WAT_DIR, 'Cargo.toml'), join(copy, 'Cargo.toml'));
    copyFileSync(join(WAT_DIR, 'src', 'main.rs'), join(copy, 'src', 'main.rs'));
    const lock = readFileSync(join(WAT_DIR, 'Cargo.lock'), 'utf8').split(/\n(?=\[\[)/).filter((block) => !block.startsWith('[[patch.unused]]')).join('\n').replace(/\n*$/, '\n');
    writeFileSync(join(copy, 'Cargo.lock'), lock);
    const error = cargo(['build', '--locked'], copy, { CARGO_TARGET_DIR: WAT_TARGET });
    if (error) blocked(`#544's assembler (tests/acceptance/544/wat, built from a copy outside the checkout) didn't build: ${error}`);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
  watBin = join(WAT_TARGET, 'debug', 'acceptance-544-wat');
  return watBin;
}
export function assemble(name: string, text: string): Program {
  const dir = mkdtempSync(join(tmpdir(), 'deep-543-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${redact((run.stderr ?? '').slice(-2000))}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    return { name, bytes, sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-543-')); made.push(d); return d; };
}

export const SESSION = 'sess-543';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-543', name: 'Test agent: game input', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const CLOCK: JsonObject = { lead: 2 * MS, check: MS / 2 };
export const WINDOW: [number, number] = [1512, 982];
const DISPLAY: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' };
export const DOC = (n: number): string => `01JB543D${String(n).padStart(18, '0')}`;
export type Rect = [number, number, number, number];
export const P1: Rect = [0, 0, 480, 240];
export const P2: Rect = [480, 0, 320, 240];
export const CARD_ASK = 'ask:01JB543A0000000000000001';

export interface Shown { doc: string; panel?: string; inside?: 'return_card' }
export interface ScenarioOptions { panels?: Record<string, Rect>; reducedMotion?: boolean; cardAt?: number }
export function scenario(evidence: string, docs: Shown[], calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  const panels = o.panels ?? { p1: P1 };
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: CLOCK, displays: [DISPLAY], window: WINDOW,
    panels: Object.fromEntries(Object.entries(panels).map(([id, rect]) => [id, { rect }])),
    docs: Object.fromEntries(docs.map((d) => [d.doc, { panel: d.panel ?? 'p1', ...(d.inside ? { inside: d.inside } : {}) }])),
    ...(o.reducedMotion ? { reduced_motion: true } : {}),
    ...(o.cardAt !== undefined ? { card: { ask: CARD_ASK, question: 'Apply the migration to the staging database?', options: [{ id: 'yes', label: 'Apply' }, { id: 'no', label: 'Not now' }], size: [420, 220], at: o.cardAt } } : {}),
    calls,
  };
}

export interface Answer { status: number | null; signal: string | null; line: JsonValue; stdout: string; stderr: string }
export function answerShow(bin: string, args: string[], sc: JsonObject, what: string): Answer {
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show ${args.join(' ')} did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  const stdout = r.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '');
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = String(line); }
  return { status: r.status, signal: r.signal, line, stdout: redact(stdout.slice(0, 800)), stderr: redact((r.stderr ?? '').slice(-1500)) };
}
export function runShowWith(bin: string, sc: JsonObject, what: string, needs = ''): JsonObject[] {
  const a = answerShow(bin, ['run'], sc, what);
  expect(a.status, `${what}: deep-show run exits 0 (${a.signal ?? 'no signal'}); stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(0);
  const out = obj(a.line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true)${needs ? `, which ${needs}` : ''}; it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}
export const runShow = (sc: JsonObject, what: string, needs = ''): JsonObject[] => runShowWith(binOf('deep-show'), sc, what, needs);

export interface SealRefusal { reason: string; modules: string[]; registry: string; entries: string[]; rules: string[]; arrays: string[]; what: string; raw: JsonObject }
export function sealRefusalOf(bin: string, args: string[], what: string): SealRefusal {
  const a = answerShow(bin, args, { evidence: tmpdir(), calls: [{ call: 'registry' }] }, what);
  expect(a.status, `${what}: the startup exits 2 with the seal's refusal; stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(2);
  const raw = obj(a.line, `${what}: the refusal`);
  expect([raw['ok'], raw['code']], `${what}: the line is the seal's refusal: ${show(raw)}`).toEqual([false, 'seal_refused']);
  const strings = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : []);
  const text = (v: JsonValue | undefined): string => (typeof v === 'string' ? v : '');
  return { reason: text(raw['reason']), modules: strings(raw['modules']), registry: text(raw['registry']), entries: strings(raw['entries']), rules: strings(raw['rules']), arrays: strings(raw['arrays']), what: text(raw['what']), raw };
}

export const LOCK_SURFACE = 'holds this suite\'s `pointer_lock` call and `motion` events (README: The surface under test)';
export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  private add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, Math.round(at));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  get now(): number { return this.last; }
  atOf(i: number): number { return this.calls[i]!['at'] as number; }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1); }
  input(event: JsonObject, at: number, panel = 'p1'): number { return this.add({ call: 'input', panel, event }, at); }
  click(pos: readonly number[], at: number, more: JsonObject = {}, panel = 'p1'): number {
    const i = this.input({ type: 'down', pos: [...pos], button: 'primary', ...more }, at, panel);
    this.input({ type: 'up', pos: [...pos], button: 'primary', ...more }, at + 1, panel);
    return i;
  }
  motion(delta: readonly number[], at: number): number { return this.input({ type: 'motion', delta: [...delta] }, at); }
  key(code: string, key: string, at: number): number { return this.input({ type: 'key', code, key, phase: 'down' }, at); }
  scope(at: number, panel = 'p1'): number { return this.add({ call: 'scope', panel }, at); }
  lock(at = this.last + MS): number { return this.add({ call: 'pointer_lock' }, at); }
  track(doc: string, at = this.last + MS): number { return this.add({ call: 'track', doc }, at); }
  logic(doc: string, steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...more }, this.last + MS); }
  call(c: JsonObject, at = this.last + MS): number { return this.add(c, at); }
}

export function errorsOf(reply: JsonObject): JsonObject[] {
  return (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i): i is JsonObject => isObject(i) && i['severity'] === 'error');
}
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errorsOf(reply).map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Entry { control: string; t: number; step: number; value: JsonValue; writer: string; serial: number | null }
export function entriesOf(list: JsonValue | undefined, what: string): Entry[] {
  return arr(list, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const t = num(o['t'], `${what}[${i}].t`);
    return { control: String(o['control'] ?? ''), t, step: t / STEP, value: o['value'] ?? null, writer: String(o['writer'] ?? ''), serial: typeof o['serial'] === 'number' ? o['serial'] : null };
  });
}
export const appendedOf = (reply: JsonObject, what: string): Entry[] => entriesOf(reply['appended'], `${what}: appended (${show(reply, 500)})`);
export const named = (e: Entry): string => `the entry {control: ${e.control}, step ${Number.isInteger(e.step) ? e.step : e.step.toFixed(3)}, value ${show(e.value, 200)}}`;
export interface Held { hash: string; entries: Entry[]; raw: JsonObject[] }
export function trackOf(reply: JsonObject, what: string): Held {
  expect(reply['code'], `${what}: the track call answers: ${show(reply, 600)}`).toBeUndefined();
  const raw = arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`));
  return { hash: str(reply['hash'], `${what}: hash`), entries: entriesOf(raw, `${what}: track`), raw };
}
export interface Look { dx: number; dy: number }
export function lookOf(e: Entry): Look | null {
  const v = e.value;
  return isObject(v) && typeof v['dx'] === 'number' && typeof v['dy'] === 'number' ? { dx: v['dx'], dy: v['dy'] } : null;
}
export const looksOn = (entries: Entry[], control: string): Entry[] => entries.filter((e) => e.control === control && lookOf(e) !== null);
export function lookFailures(got: Entry[], want: { dx: number; dy: number; step: number }[], what: string): string[] {
  const failures: string[] = [];
  if (got.length !== want.length) failures.push(`${what}: ${got.length} look entries (${got.map(named).join('; ') || 'none'}), want ${want.length}: ${want.map((w) => `(${w.dx}, ${w.dy}) at step ${w.step}`).join(', ') || 'none'}`);
  want.forEach((w, i) => {
    const e = got[i];
    if (!e) return;
    const l = lookOf(e)!;
    if (l.dx !== w.dx || l.dy !== w.dy) failures.push(`${what}: ${named(e)}, want the look entry (${w.dx}, ${w.dy})`);
    if (e.step < w.step || e.step > w.step + 1) failures.push(`${what}: ${named(e)} is stamped outside steps ${w.step} to ${w.step + 1}`);
    if (e.writer !== 'you' || e.serial === null || e.serial <= 0) failures.push(`${what}: ${named(e)} is not yours with a gesture serial (writer ${e.writer}, serial ${String(e.serial)})`);
  });
  return failures;
}

export interface LockEvent { t: number; event: string; panel: string; control: string; cause: string; serial: number | null }
export interface LockState { held: { panel: string; control: string } | null; transcript: LockEvent[] }
export function lockOf(reply: JsonObject, what: string): LockState {
  expect(reply['code'], `${what}: the pointer_lock call answers: ${show(reply, 600)}`).toBeUndefined();
  expect('held' in reply, `${what}: pointer_lock answers {held, transcript}, got ${show(reply, 600)}`).toBe(true);
  const h = reply['held'];
  const transcript = arr(reply['transcript'], `${what}: transcript`).map((x, i) => {
    const o = obj(x, `${what}: transcript[${i}]`);
    return { t: num(o['t'], `${what}: transcript[${i}].t`), event: String(o['event'] ?? ''), panel: String(o['panel'] ?? ''), control: String(o['control'] ?? ''), cause: String(o['cause'] ?? ''), serial: typeof o['serial'] === 'number' ? o['serial'] : null };
  });
  return { held: isObject(h) ? { panel: String(h['panel'] ?? ''), control: String(h['control'] ?? '') } : null, transcript };
}
export const heldText = (s: LockState): string => (s.held ? `locked to ${s.held.control} in ${s.held.panel}` : 'not locked');
export const transcriptText = (s: LockState): string => s.transcript.map((e) => `${e.event} (${e.cause}) at step ${(e.t / STEP).toFixed(2)}`).join(', ') || 'empty';

export interface Camera { target: number[]; viewWidth: number; position: number[] | null }
export function cameraOf(reply: JsonObject, what: string): Camera {
  const cam = obj(obj(reply['state'], `${what}: state (${show(reply, 400)})`)['camera'], `${what}: state.camera`);
  const list = (v: JsonValue | undefined, w: string): number[] => arr(v, w).map((x, i) => num(x, `${w}[${i}]`));
  return { target: list(cam['target'], `${what}: camera.target`), viewWidth: num(cam['view_width'], `${what}: camera.view_width`), position: Array.isArray(cam['position']) ? list(cam['position'], `${what}: camera.position`) : null };
}
export const near = (a: readonly number[], b: readonly number[], eps = 1e-6): boolean => a.length >= b.length && b.every((x, i) => Math.abs(a[i]! - x) <= eps);

export interface LogicStep { step: number; arrays: Record<string, JsonValue[]> }
export function logicOf(reply: JsonObject, what: string): LogicStep[] {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  return arr(reply['steps'], `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return { step: num(o['step'], `${what}: steps[${i}].step`), arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])) };
  });
}
export function numbersAt(steps: LogicStep[], k: number, name: string): number[] {
  const a = steps.find((s) => s.step === k)?.arrays[name];
  const flat = Array.isArray(a) ? (a as JsonValue[]).flat(2) : null;
  expect(flat !== null && flat.every((v) => typeof v === 'number'), `step ${k} holds ${name} as numbers, got ${show(a as JsonValue | undefined, 300)}`).toBe(true);
  return flat as number[];
}

export interface InputRun { fps: number; hash: string; track: Entry[]; results: JsonObject[] }
export function runInput(doc: JsonObject, rates: number[], ops: JsonObject[], what: string): InputRun[] {
  const lines = rates.map((f) => ({ doc, viewport: [P1[2], P1[3]], fps: [f, 1], ops }));
  const r = spawnSync(binOf('deep-input'), ['input'], { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer per session`).toBe(lines.length);
  return out.map((l, i) => {
    let parsed: JsonValue;
    try { parsed = JSON.parse(l) as JsonValue; } catch { parsed = l; }
    const a = obj(parsed, `${what} at ${rates[i]} frames a second: the answer`);
    expect(a['ok'], `${what} at ${rates[i]} frames a second: deep-input plays the session (ok: true), which holds this suite's \`look\` op (README: The surface under test); it answered ${show(a, 800)}`).toBe(true);
    return {
      fps: rates[i]!, hash: str(a['hash'], `${what} at ${rates[i]} frames a second: hash`), track: entriesOf(a['track'], `${what} at ${rates[i]} frames a second: track`),
      results: arr(a['results'], `${what} at ${rates[i]} frames a second: results`).map((x, j) => obj(x, `results[${j}]`)),
    };
  });
}

export const load = (): number => loadavg()[0]!;
interface Bench { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => JsonObject; validateBudgets: (current: unknown, base: unknown) => void }
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
export async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<JsonObject> {
  const b = await bench();
  return b.judgeLimit({ limit, runs, fingerprint: b.fingerprint(), loads });
}
export async function timingProblem(): Promise<string> {
  const now = load();
  const v = await judgeLimit(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start: now, end: now })));
  return v['status'] === 'PASS' ? '' : String(v['reason'] ?? v['status']);
}
export async function validateBudgets(current: JsonObject, base: JsonObject): Promise<void> {
  (await bench()).validateBudgets(current, base);
}
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function runScreen(sc: JsonObject, out: string, t: number, scale: number, what: string): Buffer {
  const a = answerShow(binOf('deep-show'), ['screen'], { ...sc, out, t, scale }, what);
  if (isObject(a.line) && a.line['code'] === 'unsupported_platform') inconclusive(`${what}: the app's window draws on macOS; this is ${process.platform}`);
  const o = obj(a.line, `${what}: deep-show screen's answer (stderr ${a.stderr})`);
  expect(o['ok'], `${what}: deep-show screen draws the window: ${show(o)}`).toBe(true);
  expect(existsSync(out), `${what}: the window's PNG is written`).toBe(true);
  return readFileSync(out);
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body) >>> 0, body.length + 4);
  return out;
}
function chunksOf(png: Buffer, what: string): { type: string; data: Buffer }[] {
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${what} is a PNG`).toBe(true);
  const out: { type: string; data: Buffer }[] = [];
  for (let at = 8; at + 8 <= png.length;) {
    const size = png.readUInt32BE(at);
    out.push({ type: png.toString('latin1', at + 4, at + 8), data: png.subarray(at + 8, at + 8 + size) });
    at += size + 12;
  }
  return out;
}
export function pngSize(png: Buffer, what: string): [number, number] {
  const header = chunksOf(png, what).find((c) => c.type === 'IHDR');
  expect(header, `${what} holds a header`).toBeDefined();
  return [header!.data.readUInt32BE(0), header!.data.readUInt32BE(4)];
}
export function recordingOf(frames: Buffer[], perSecond: number): Buffer {
  const parts = frames.map((f, i) => chunksOf(f, `frame ${i}`));
  const header = parts[0]!.find((c) => c.type === 'IHDR')!.data;
  parts.forEach((p, i) => expect(p.find((c) => c.type === 'IHDR')!.data.equals(header), `frame ${i} has the first frame's size and pixel format`).toBe(true));
  const u32 = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0, 0); return b; };
  const u16 = (n: number): Buffer => { const b = Buffer.alloc(2); b.writeUInt16BE(n, 0); return b; };
  let sequence = 0;
  const out: Buffer[] = [PNG_SIGNATURE, chunk('IHDR', header), chunk('acTL', Buffer.concat([u32(frames.length), u32(0)]))];
  parts.forEach((p, i) => {
    out.push(chunk('fcTL', Buffer.concat([u32(sequence++), header.subarray(0, 8), u32(0), u32(0), u16(1), u16(perSecond), Buffer.from([0, 0])])));
    for (const c of p.filter((x) => x.type === 'IDAT')) out.push(i === 0 ? chunk('IDAT', c.data) : chunk('fdAT', Buffer.concat([u32(sequence++), c.data])));
  });
  out.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(out);
}
export function pngOf(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number], deflate: (raw: Buffer) => Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (1 + 4 * width));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows.set(pixel(x, y), y * (1 + 4 * width) + 1 + 4 * x);
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflate(rows)), chunk('IEND', Buffer.alloc(0))]);
}
