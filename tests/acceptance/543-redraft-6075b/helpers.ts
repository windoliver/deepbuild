import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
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
export const TIMEOUT = 600_000;
const RUN_TIMEOUT = 300_000;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const MS = FLICKS / 1000;
export const VSYNC = FLICKS / 120;
export const atStep = (k: number): number => Math.round(k * STEP);

export const AC4_ID = '#543.b5de2937';
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function criterion(text: string): string {
  const id = `#543.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== AC4_ID) throw Error(`criterion 4 as this file quotes it hashes to ${id}; the issue's criterion 4 is ${AC4_ID}`);
  return `AC4 ${id}`;
}

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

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
const canon = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
};
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|was not used|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`);
  return '';
}
const BUILD_ARGS = ['build', '--locked', '--bin', 'deep-show'];
let binsDir = '';
let built: { bin: string; error: string } | null = null;
function buildShow(): { bin: string; error: string } {
  if (built) return built;
  binsDir = mkdtempSync(join(tmpdir(), 'deep-543b-bins-'));
  const bin = join(binsDir, 'deep-show');
  const error = cargo(BUILD_ARGS, REPO, {});
  if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  built = { bin, error };
  return built;
}
export function prebuildShow(): void {
  beforeAll(() => { buildShow(); }, BUILD_TIMEOUT);
}
export function showBin(): string {
  const out = buildShow();
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `deep-show builds on this host: cargo ${BUILD_ARGS.join(' ')}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built = null; });

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-543b-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const copy = mkdtempSync(join(tmpdir(), 'deep-543b-assembler-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'deep-543b-wat-'));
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
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-543b-')); made.push(d); return d; };
}

export const SESSION = 'sess-543';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-543', name: 'Test agent: game input', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
export const OTHER_PID = 3002;
const CLOCK: JsonObject = { lead: 2 * MS, check: MS / 2 };
const WINDOW: [number, number] = [1512, 982];
const DISPLAY: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' };
export const DOC = (n: number): string => `01JB543E${String(n).padStart(18, '0')}`;
export type Rect = [number, number, number, number];
export const P1: Rect = [0, 0, 480, 240];
export const P2: Rect = [480, 0, 320, 240];
export const CARD_ASK = 'ask:01JB543B0000000000000001';

export interface Shown { doc: string; panel: string }
export function scenario(evidence: string, docs: Shown[], panels: Record<string, Rect>, calls: JsonObject[], cardAt?: number): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: CLOCK, displays: [DISPLAY], window: WINDOW,
    panels: Object.fromEntries(Object.entries(panels).map(([id, rect]) => [id, { rect }])),
    docs: Object.fromEntries(docs.map((d) => [d.doc, { panel: d.panel }])),
    ...(cardAt !== undefined ? { card: { ask: CARD_ASK, question: 'Apply the migration to the staging database?', options: [{ id: 'yes', label: 'Apply' }, { id: 'no', label: 'Not now' }], size: [420, 220], at: cardAt } } : {}),
    calls,
  };
}

export function runShow(sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = String(line); }
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${redact((r.stdout ?? '').slice(0, 800))}; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = obj(line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true), which holds its \`pointer_lock\` and \`card\` calls and \`motion\` events; it answered ${show(out)}`).toBe(true);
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
  input(event: JsonObject, at: number, panel = 'p1'): number { return this.add({ call: 'input', panel, event }, at); }
  click(pos: readonly number[], at: number, more: JsonObject = {}, panel = 'p1'): number {
    const i = this.input({ type: 'down', pos: [...pos], button: 'primary', ...more }, at, panel);
    this.input({ type: 'up', pos: [...pos], button: 'primary', ...more }, at + 1, panel);
    return i;
  }
  motion(delta: readonly number[], at: number): number { return this.input({ type: 'motion', delta: [...delta] }, at); }
  key(code: string, key: string, at: number): number { return this.input({ type: 'key', code, key, phase: 'down' }, at); }
  lock(at = this.last + MS): number { return this.add({ call: 'pointer_lock' }, at); }
  card(at = this.last + MS): number { return this.add({ call: 'card' }, at); }
  track(doc: string, at = this.last + MS): number { return this.add({ call: 'track', doc }, at); }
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
export const appendedOf = (reply: JsonObject, what: string): Entry[] => (reply['appended'] === undefined ? [] : entriesOf(reply['appended'], `${what}: appended (${show(reply, 500)})`));
export const named = (e: Entry): string => `the entry {control: ${e.control}, step ${Number.isInteger(e.step) ? e.step : e.step.toFixed(3)}, value ${show(e.value, 200)}}`;
export function trackOf(reply: JsonObject, what: string): Entry[] {
  expect(reply['code'], `${what}: the track call answers: ${show(reply, 600)}`).toBeUndefined();
  str(reply['hash'], `${what}: hash`);
  return entriesOf(reply['track'], `${what}: track`);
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
  });
  return failures;
}

export interface LockEvent { t: number; event: string; panel: string; control: string; cause: string }
export interface LockState { held: { panel: string; control: string } | null; transcript: LockEvent[] }
export function lockOf(reply: JsonObject, what: string): LockState {
  expect(reply['code'], `${what}: the pointer_lock call answers: ${show(reply, 600)}`).toBeUndefined();
  expect('held' in reply, `${what}: pointer_lock answers {held, transcript}, got ${show(reply, 600)}`).toBe(true);
  const h = reply['held'];
  const transcript = arr(reply['transcript'], `${what}: transcript`).map((x, i) => {
    const o = obj(x, `${what}: transcript[${i}]`);
    return { t: num(o['t'], `${what}: transcript[${i}].t`), event: String(o['event'] ?? ''), panel: String(o['panel'] ?? ''), control: String(o['control'] ?? ''), cause: String(o['cause'] ?? '') };
  });
  return { held: isObject(h) ? { panel: String(h['panel'] ?? ''), control: String(h['control'] ?? '') } : null, transcript };
}
export const heldText = (s: LockState): string => (s.held ? `locked to ${s.held.control} in ${s.held.panel}` : 'not locked');
export const transcriptText = (s: LockState): string => s.transcript.map((e) => `${e.event} (${e.cause}) at step ${(e.t / STEP).toFixed(2)}`).join(', ') || 'empty';

export interface CardStates { state: string; states: { state: string; at: number }[] }
export function cardOf(reply: JsonObject, what: string): CardStates {
  const card = obj(reply['card'], `${what}: the card call's card (${show(reply, 600)})`);
  const states = arr(card['states'], `${what}: card.states`).map((s, i) => {
    const o = obj(s, `${what}: card.states[${i}]`);
    return { state: str(o['state'], `${what}: card.states[${i}].state`), at: num(o['at'], `${what}: card.states[${i}].at`) };
  });
  return { state: String(card['state'] ?? ''), states };
}
