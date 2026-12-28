import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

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
const RUN_TIMEOUT = 1_800_000;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const atStep = (k: number): number => k * STEP;
export const atSeconds = (s: number): number => Math.round(s * FLICKS);

export const ID = {
  1: '#541.0eda580d',
  2: '#541.5c254a7d',
  3: '#541.f6c8d9d9',
  4: '#541.5dab715e',
  5: '#541.f525794d',
  6: '#541.5bd0228a',
  7: '#541.c3425b24',
  8: '#541.75984d25',
  9: '#541.c1707692',
  10: '#541.8f9bf5db',
  11: '#541.e9649058',
  12: '#541.484fc6e0',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#541.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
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

export type Bin = 'deep-show' | 'deep-input';
function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|was not used|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`);
  return '';
}
let binsDir = '';
const built = new Map<Bin, { bin: string; error: string }>();
function build(name: Bin): { bin: string; error: string } {
  const known = built.get(name);
  if (known) return known;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-541-bins-'));
  const bin = join(binsDir, name);
  const error = cargo(['build', '--locked', '--bin', name], REPO, {});
  if (error === '') copyFileSync(join(TARGET, 'debug', name), bin);
  const out = { bin, error };
  built.set(name, out);
  return out;
}
export function prebuild(...names: Bin[]): void {
  beforeAll(() => { for (const n of names) build(n); });
}
export function binOf(name: Bin): string {
  const out = build(name);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `${name} builds on this host: cargo build --locked --bin ${name}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-541-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const copy = mkdtempSync(join(tmpdir(), 'deep-541-assembler-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'deep-541-wat-'));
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
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-541-')); made.push(d); return d; };
}

export const SESSION = 'sess-541';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-541', name: 'Test agent: game input', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
export const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 };
export const DOC = (n: number): string => `01JB541D${String(n).padStart(18, '0')}`;
export type Layout = 'us' | 'azerty' | 'ru';

export interface ScenarioOptions { layout?: Layout; savesDir?: string }
export function scenario(evidence: string, doc: string, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 480, 240] } }, docs: { [doc]: { panel: 'p1' } }, clock: CLOCK, display: [1600, 900],
    ...(o.layout ? { layout: o.layout } : {}), ...(o.savesDir ? { saves_dir: o.savesDir } : {}), calls,
  };
}
export function runShow(sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(binOf('deep-show'), ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${redact(stdout.slice(0, 800))}; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: deep-show run writes one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true); it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  private add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, at);
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1); }
  input(event: JsonObject, at: number): number { return this.add({ call: 'input', panel: 'p1', event }, at); }
  press(code: string, key: string, at: number): number {
    const i = this.input({ type: 'key', code, key, phase: 'down' }, at);
    this.input({ type: 'key', code, key, phase: 'up' }, at + STEP / 2);
    return i;
  }
  set(control: string, value: number, at: number): number { return this.input({ type: 'control', control, value }, at); }
  logic(doc: string, steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...more }, this.last + STEP); }
  drawn(doc: string, t: number): number { return this.add({ call: 'eval', doc, t, texts: true }, this.last + STEP); }
  keymap(): number { return this.add({ call: 'keymap' }, this.last + STEP); }
  regions(doc: string, item: string): number { return this.add({ call: 'deep_query', session: SESSION, doc, what: 'logic', items: [item], steps: [0] }, this.last + STEP); }
}

export function presented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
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
export const actionEntry = (index: number, repeat = 0): JsonObject => ({ action: index, repeat });
export const stickEntry = (stick: 'left' | 'right', x: number, y: number): JsonObject => ({ stick, x, y });
export const triggerEntry = (trigger: 'l2' | 'r2', value: number): JsonObject => ({ trigger, value });
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
}
export function yours(e: Entry, what: string): void {
  expect(e.writer, `${what}: ${named(e)} is stamped as input from you`).toBe('you');
  expect(e.serial !== null && Number.isInteger(e.serial) && e.serial > 0, `${what}: ${named(e)} carries a gesture serial, got ${String(e.serial)}`).toBe(true);
}

export interface LogicStep { step: number; arrays: Record<string, JsonValue[]>; hash: JsonValue }
export interface LogicRun { steps: LogicStep[]; track: JsonObject[]; check: JsonObject | null; reply: JsonObject }
export function logicOf(reply: JsonObject, what: string): LogicRun {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  const steps = arr(reply['steps'], `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return { step: num(o['step'], `${what}: steps[${i}].step`), arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])), hash: o['hash'] ?? null };
  });
  const track = arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`));
  return { steps, track, check: isObject(reply['check']) ? reply['check'] : null, reply };
}
export function checkpointsOf(run: LogicRun, item: string, what: string): { step: number; hash: string }[] {
  const held = obj(run.reply['checkpoints'], `${what}: checkpoints`)[item];
  return arr(held, `${what}: checkpoints.${item}`).map((c, i) => {
    const o = obj(c, `${what}: checkpoints.${item}[${i}]`);
    return { step: num(o['step'], `${what}: checkpoints.${item}[${i}].step`), hash: str(o['deep_hash'], `${what}: checkpoints.${item}[${i}].deep_hash`) };
  });
}
export function ints(run: LogicRun, k: number, name: string): number[] {
  const a = run.steps.find((s) => s.step === k)?.arrays[name];
  expect(Array.isArray(a) && a.every((v) => typeof v === 'number'), `step ${k} holds ${name} as numbers, got ${show(a as JsonValue | undefined, 300)}`).toBe(true);
  return a as number[];
}
export const controlEntries = (track: JsonObject[], control: string, what: string): Entry[] => entriesOf(track.filter((e) => e['control'] === control), what);

export interface Region { region: string; name: string; offset: number; size: number }
export function regionsOf(reply: JsonObject, item: string, what: string): Region[] {
  const held = obj(obj(reply['logic'], `${what}: deep_query's logic (${show(reply, 800)})`)[item], `${what}: logic.${item}`);
  return arr(obj(held['region_map'], `${what}: region_map`)['entries'], `${what}: region_map.entries`).map((e, i) => {
    const o = obj(e, `${what}: region ${i}`);
    return { region: str(o['region'], 'region'), name: str(o['name'], 'name'), offset: num(o['offset'], 'offset'), size: num(o['size'], 'size') };
  });
}
export function regionAt(map: Region[], region: 'reads' | 'writes', name: string): number {
  const e = map.find((x) => x.region === region && x.name === name);
  expect(e, `the region map has the ${region} entry ${name}: ${show(map as unknown as JsonValue, 1200)}`).toBeTruthy();
  return e!.offset;
}

export interface InputRun { fps: number; hash: string; track: Entry[] }
export function runInput(doc: JsonObject, rates: number[], ops: JsonObject[], what: string): InputRun[] {
  const lines = rates.map((f) => ({ doc, viewport: [480, 240], fps: [f, 1], ops }));
  const r = spawnSync(binOf('deep-input'), ['input'], { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer per session`).toBe(lines.length);
  return out.map((l, i) => {
    let parsed: JsonValue;
    try { parsed = JSON.parse(l) as JsonValue; } catch { parsed = l; }
    const a = obj(parsed, `${what} at ${rates[i]} frames a second: the answer`);
    expect(a['ok'], `${what} at ${rates[i]} frames a second: deep-input plays the session (ok: true); it answered ${show(a, 800)}`).toBe(true);
    return { fps: rates[i]!, hash: str(a['hash'], `${what} at ${rates[i]} frames a second: hash`), track: entriesOf(a['track'], `${what} at ${rates[i]} frames a second: track`) };
  });
}

export interface Codes { keys: Record<string, number>; pad: Record<string, number>; families: Record<string, Record<string, string>> }
export function codeTable(): Codes {
  const r = spawnSync(binOf('deep-input'), ['codes'], { cwd: REPO, encoding: 'utf8', maxBuffer: 16 * MIB, timeout: 120_000, killSignal: 'SIGKILL' });
  expect(r.status, `deep-input codes prints the documented code table and exits 0; stderr: ${redact((r.stderr ?? '').slice(-600))}`).toBe(0);
  let parsed: JsonValue;
  try { parsed = JSON.parse((r.stdout ?? '').trim()) as JsonValue; } catch { parsed = (r.stdout ?? '').slice(0, 300); }
  const t = obj(parsed, 'deep-input codes: the table');
  const codes = (v: JsonValue | undefined, what: string): Record<string, number> => Object.fromEntries(Object.entries(obj(v, what)).map(([k, c]) => [k, num(c, `${what}.${k}`)]));
  const families = Object.fromEntries(Object.entries(obj(t['families'], 'the table\'s families')).map(([f, g]) => [f, Object.fromEntries(Object.entries(obj(g, `families.${f}`)).map(([b, s]) => [b, str(s, `families.${f}.${b}`)]))]));
  return { keys: codes(t['keys'], 'the table\'s keys'), pad: codes(t['pad'], 'the table\'s pad'), families };
}
export function keyCode(table: Codes, code: string): number {
  const c = table.keys[code];
  expect(typeof c === 'number' && Number.isInteger(c) && c > 0, `the code table gives the physical key ${code} a code above 0 (0 keeps the declared chord), got ${String(c)}`).toBe(true);
  return c!;
}
