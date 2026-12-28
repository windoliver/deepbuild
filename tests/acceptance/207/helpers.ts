import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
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
  1: '#207.6cabf8c8',
  2: '#207.5151cd95',
  3: '#207.69c2a730',
  4: '#207.1b10cba6',
  5: '#207.28ec682a',
  6: '#207.c6e7ab3c',
  7: '#207.62ed4635',
  8: '#207.88dac7f0',
  9: '#207.d749023e',
  10: '#207.4b3dc059',
  11: '#207.8482c39f',
  12: '#207.355a8b4f',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#207.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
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
export const names = (v: unknown, w: string): boolean => word(w).test(JSON.stringify(v) ?? '');
export const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(6).replace(/0+$/, '').replace(/\.$/, ''));

export type Build = 'deep-show' | 'deep-input' | 'no-motion';
export const NO_MOTION_FEATURE = 'test-leave-out-motion-backend';
const FEATURES: Record<Build, string[]> = { 'deep-show': [], 'deep-input': [], 'no-motion': [NO_MOTION_FEATURE] };
const binName = (b: Build): string => (b === 'deep-input' ? 'deep-input' : 'deep-show');
export function declared(feature: string): boolean {
  const manifest = readFileSync(join(REPO, 'crates', 'deep-show', 'Cargo.toml'), 'utf8');
  return new RegExp(`^${feature.replace(/-/g, '\\-')}\\s*=`, 'm').test(manifest);
}
const LANE_BINS = ['deep-show', 'deep-input', 'deep-logic', 'deep-canvas'];
const buildArgs = (b: Build, release: boolean): string[] => [
  'build', '--locked', ...(release ? ['--release'] : []),
  ...(FEATURES[b].length ? ['--bin', binName(b), '--features', FEATURES[b].join(',')] : LANE_BINS.flatMap((n) => ['--bin', n])),
];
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
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-207-bins-'));
  const bin = join(binsDir, `${binName(b)}-${tag}`);
  const missing = FEATURES[b].filter((f) => !declared(f));
  const error = missing.length
    ? `deep-show declares no cargo feature ${missing.join(', ')} (README: Builds), so \`${buildCommand(b, release)}\` can't build`
    : cargo(buildArgs(b, release), REPO, {});
  if (error === '') copyFileSync(join(TARGET, release ? 'release' : 'debug', binName(b)), bin);
  const out = { bin, error };
  built.set(tag, out);
  return out;
}
export function prebuild(...list: Build[]): void {
  beforeAll(() => { for (const n of list) build(n); }, BUILD_TIMEOUT);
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
const WAT_TARGET = join(TARGET, 'acceptance-207-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const copy = mkdtempSync(join(tmpdir(), 'deep-207-assembler-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'deep-207-wat-'));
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
export function getEvidence(evidence: string, h: string, what: string): Buffer {
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${h}`).toBe(true);
  return readFileSync(path);
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-207-')); made.push(d); return d; };
}

export const SESSION = 'sess-207';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-207', name: 'Test agent: device controls', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const CLOCK: JsonObject = { lead: 2 * MS, check: MS / 2 };
export const WINDOW: [number, number] = [1512, 982];
const DISPLAY: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' };
export const DOC = (n: number): string => `01JB207D${String(n).padStart(18, '0')}`;
export type Rect = [number, number, number, number];
export const P1: Rect = [0, 0, 480, 240];
export const P2: Rect = [480, 0, 480, 240];
export const P3: Rect = [960, 0, 480, 240];
export const CARD_ASK = 'ask:01JB207A0000000000000001';
export const CARD_OPTIONS = [{ id: 'yes', label: 'Apply' }, { id: 'no', label: 'Not now' }];

export interface ScenarioOptions { panels?: Record<string, Rect>; cardAt?: number }
export function scenario(evidence: string, docs: Record<string, string>, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  const panels = o.panels ?? { p1: P1 };
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: CLOCK, displays: [DISPLAY], window: WINDOW,
    panels: Object.fromEntries(Object.entries(panels).map(([id, rect]) => [id, { rect }])),
    docs: Object.fromEntries(Object.entries(docs).map(([doc, panel]) => [doc, { panel }])),
    ...(o.cardAt !== undefined ? { card: { ask: CARD_ASK, question: 'Apply the migration to the staging database?', options: CARD_OPTIONS, size: [420, 220], at: o.cardAt } } : {}),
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
export const SURFACE = 'holds this suite\'s device events, calls and fields (README: The surface under test)';
export function runShowWith(bin: string, sc: JsonObject, what: string, planted?: string): JsonObject[] {
  const args = planted ? ['run', '--planted', planted] : ['run'];
  const a = answerShow(bin, args, sc, what);
  expect(a.status, `${what}: deep-show ${args.join(' ')} exits 0 (${a.signal ?? 'no signal'}); stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(0);
  const out = obj(a.line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show ${args.join(' ')} takes the scenario (ok: true), which ${SURFACE}; it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}
export const runShow = (sc: JsonObject, what: string, planted?: string): JsonObject[] => runShowWith(binOf('deep-show'), sc, what, planted);

export interface SealRefusal { registry: string; entries: string[]; rules: string[]; raw: JsonObject }
export function sealRefusalOf(bin: string, planted: string, what: string): SealRefusal {
  const a = answerShow(bin, ['run', '--planted', planted], { evidence: tmpdir(), calls: [{ call: 'registry' }] }, what);
  expect(a.status, `${what}: the startup with --planted ${planted} exits 2 with the seal's refusal; stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(2);
  const raw = obj(a.line, `${what}: the refusal`);
  expect([raw['ok'], raw['code']], `${what}: the line is the seal's refusal, not a startup that doesn't know the plant: ${show(raw)}`).toEqual([false, 'seal_refused']);
  const strings = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : []);
  return { registry: typeof raw['registry'] === 'string' ? raw['registry'] : '', entries: strings(raw['entries']), rules: strings(raw['rules']), raw };
}

export function hex(bytes: number[]): string {
  return Buffer.from(bytes.map((b) => b & 255)).toString('hex');
}
export const i16le = (v: number): number[] => [v & 255, (v >> 8) & 255];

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
  input(event: JsonObject, at: number, panel = 'p1', more: JsonObject = {}): number { return this.add({ call: 'input', panel, event, ...more }, at); }
  device(cls: string, value: JsonObject, at: number, panel = 'p1', more: JsonObject = {}): number { return this.input({ type: 'device', class: cls, value, t: Math.round(at) }, at, panel, more); }
  click(pos: readonly number[], at: number, panel = 'p1'): number {
    const i = this.input({ type: 'down', pos: [...pos], button: 'primary' }, at, panel);
    this.input({ type: 'up', pos: [...pos], button: 'primary' }, at + 1, panel);
    return i;
  }
  key(key: string, at: number, panel = 'p1'): number { return this.input({ type: 'key', key }, at, panel); }
  track(doc: string, at = this.last + MS): number { return this.add({ call: 'track', doc }, at); }
  logic(doc: string, steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...more }, this.last + MS); }
  install(plugin: string, manifest: JsonObject, at: number): number { return this.add({ call: 'install', plugin, manifest }, at); }
  bridge(plugin: string, payload: JsonObject, at: number, more: JsonObject = {}): number { return this.add({ call: 'bridge', plugin, payload, ...more }, at); }
  call(c: JsonObject, at = this.last + MS): number { return this.add(c, at); }
}

export function errorsOf(reply: JsonObject): JsonObject[] {
  return (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i): i is JsonObject => isObject(i) && i['severity'] === 'error');
}
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errorsOf(reply).map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Entry { control: string; t: number; step: number; seq: number; value: JsonValue; writer: string; plugin: string | null; serial: number | null; raw: JsonObject }
export function entriesOf(list: JsonValue | undefined, what: string): Entry[] {
  return arr(list, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const t = num(o['t'], `${what}[${i}].t`);
    return {
      control: String(o['control'] ?? ''), t, step: t / STEP, seq: typeof o['seq'] === 'number' ? o['seq'] : -1, value: o['value'] ?? null, writer: String(o['writer'] ?? ''),
      plugin: typeof o['plugin'] === 'string' ? o['plugin'] : null, serial: typeof o['serial'] === 'number' ? o['serial'] : null, raw: o,
    };
  });
}
export const named = (e: Entry): string => `the entry {control: ${e.control}, seq ${e.seq}, step ${Number.isInteger(e.step) ? e.step : e.step.toFixed(3)}, writer ${e.writer}${e.plugin ? `, plugin ${e.plugin}` : ''}, serial ${String(e.serial)}, value ${show(e.value, 200)}}`;
export interface Held { hash: string; entries: Entry[]; raw: JsonObject[] }
export function trackOf(reply: JsonObject, what: string): Held {
  expect(reply['code'], `${what}: the track call answers: ${show(reply, 600)}`).toBeUndefined();
  const raw = arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`));
  return { hash: str(reply['hash'], `${what}: hash`), entries: entriesOf(raw, `${what}: track`), raw };
}
export const on = (h: Held, control: string): Entry[] => h.entries.filter((e) => e.control === control);

export interface LogicStep { step: number; hash: JsonValue; arrays: Record<string, JsonValue[]>; raw: JsonObject }
export function logicOf(reply: JsonObject, what: string): LogicStep[] {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  return arr(reply['steps'], `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return { step: num(o['step'], `${what}: steps[${i}].step`), hash: o['hash'] ?? null, arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])), raw: o };
  });
}
export function numbersAt(steps: LogicStep[], k: number, name: string): number[] {
  const a = steps.find((s) => s.step === k)?.arrays[name];
  const flat = Array.isArray(a) ? (a as JsonValue[]).flat(2) : null;
  expect(flat !== null && flat.every((v) => typeof v === 'number'), `step ${k} holds ${name} as numbers, got ${show(a as JsonValue | undefined, 300)}`).toBe(true);
  return flat as number[];
}
export const first = (steps: LogicStep[], k: number, name: string): number => numbersAt(steps, k, name)[0]!;
export function checkpointsOf(reply: JsonObject, what: string): Record<string, { step: JsonValue; deep_hash: JsonValue }[]> {
  const byItem = obj(reply['checkpoints'], `${what}: checkpoints (the logic run's full-state hashes, by logic item ID)`);
  return Object.fromEntries(Object.entries(byItem).map(([item, list]) => [item, arr(list, `${what}: checkpoints.${item}`).map((c, i) => {
    const o = obj(c, `${what}: checkpoints.${item}[${i}]`);
    return { step: o['step'] ?? null, deep_hash: o['deep_hash'] ?? null };
  })]));
}

export interface Suite { status: string; tracks: Record<string, { hash: string; entries: number }>; failures: JsonObject[]; raw: JsonObject }
export const RATES = ['30', '60', '120'] as const;
export function suiteOf(reply: JsonObject, what: string): Suite {
  expect(reply['code'], `${what}: the input seam's suite runs (README: seam_suite), not refused: ${show(reply, 800)}`).toBeUndefined();
  const status = str(reply['status'], `${what}: status`);
  const t = obj(reply['tracks'], `${what}: tracks (one per frame rate)`);
  const tracks: Suite['tracks'] = {};
  for (const r of RATES) {
    const one = obj(t[r], `${what}: tracks.${r}`);
    tracks[r] = { hash: str(one['hash'], `${what}: tracks.${r}.hash`), entries: num(one['entries'], `${what}: tracks.${r}.entries`) };
  }
  const failures = (Array.isArray(reply['failures']) ? reply['failures'] : []).filter(isObject);
  return { status, tracks, failures, raw: reply };
}

export interface InputRun { fps: number; hash: string; track: Entry[]; results: JsonObject[] }
export function runInput(doc: JsonObject, rates: number[], ops: JsonObject[], what: string, planted?: string): InputRun[] {
  const lines = rates.map((f) => ({ doc, viewport: [P1[2], P1[3]], fps: [f, 1], ops, ...(planted ? { planted } : {}) }));
  const r = spawnSync(binOf('deep-input'), ['input'], { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer per session`).toBe(lines.length);
  return out.map((l, i) => {
    let parsed: JsonValue;
    try { parsed = JSON.parse(l) as JsonValue; } catch { parsed = l; }
    const a = obj(parsed, `${what} at ${rates[i]} frames a second: the answer`);
    expect(a['ok'], `${what} at ${rates[i]} frames a second: deep-input plays the session (ok: true), which holds this suite's \`device\` op (README: The surface under test); it answered ${show(a, 800)}`).toBe(true);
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
export function p99(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.99) - 1)]!;
}

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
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
export type Rgb = [number, number, number];
export function pagePixel(im: Image, page: [number, number], [x, y]: [number, number]): Rgb {
  const px = Math.min(im.width - 1, Math.floor((x * im.width) / page[0]));
  const py = Math.min(im.height - 1, Math.floor((y * im.height) / page[1]));
  const o = (py * im.width + px) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
}
export const codeOff = (a: Rgb, b: Rgb): number => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k]! - b[k]!)));
export function refusedNaming(reply: JsonObject, code: string, what: string, ...words: string[]): string[] {
  if (reply['outcome'] !== 'refused') return [`${what} is ${String(reply['outcome'])}, want refused: ${show(reply['issues'] ?? reply, 1200)}`];
  const hit = errorsOf(reply).filter((x) => (code === '' || x['code'] === code) && words.every((w) => names(x, w)));
  return hit.length ? [] : [`${what}: no error${code ? ` ${code}` : ''} names ${words.join(' and ')}; the errors: ${show(errorsOf(reply), 1500)}`];
}
