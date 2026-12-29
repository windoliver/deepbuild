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

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

const CRITERION_7 = '#541.c3425b24';
export function criterion7(text: string): string {
  const id = `#541.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== CRITERION_7) throw Error(`criterion 7 as this file quotes it hashes to ${id}; the issue's criterion 7 is ${CRITERION_7}`);
  return `AC7 ${id}`;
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
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-541b-bins-'));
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
function binOf(name: Bin): string {
  const out = build(name);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `${name} builds on this host: cargo build --locked --bin ${name}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-541b-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const copy = mkdtempSync(join(tmpdir(), 'deep-541b-assembler-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'deep-541b-wat-'));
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

export function putEvidence(evidence: string, bytes: Uint8Array): void {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-541b-')); made.push(d); return d; };
}

const SESSION = 'sess-541b';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-541b', name: 'Test agent: action prompts', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 };
export const DOC = (n: number): string => `01JB541E${String(n).padStart(18, '0')}`;
export type Layout = 'us' | 'azerty';

export function scenario(evidence: string, doc: string, calls: JsonObject[], layout: Layout): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 480, 240] } }, docs: { [doc]: { panel: 'p1' } }, clock: CLOCK, display: [1600, 900],
    layout, calls,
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
  padPress(button: string, family: string, at: number): number {
    const i = this.input({ type: 'pad', button, value: 1, family }, at);
    this.input({ type: 'pad', button, value: 0, family }, at + STEP / 2);
    return i;
  }
  set(control: string, value: number, at: number): number { return this.input({ type: 'control', control, value }, at); }
  logic(doc: string, steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...more }, this.last + STEP); }
  drawn(doc: string, t: number): number { return this.add({ call: 'eval', doc, t, texts: true }, this.last + STEP); }
  regions(doc: string, item: string): number { return this.add({ call: 'deep_query', session: SESSION, doc, what: 'logic', items: [item], steps: [0] }, this.last + STEP); }
}

export function presented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Entry { control: string; step: number; value: JsonValue; writer: string; serial: number | null }
export function appendedOf(reply: JsonObject, what: string): Entry[] {
  return arr(reply['appended'], `${what}: appended (${show(reply, 500)})`).map((e, i) => {
    const o = obj(e, `${what}: appended[${i}]`);
    return { control: String(o['control'] ?? ''), step: num(o['t'], `${what}: appended[${i}].t`) / STEP, value: o['value'] ?? null, writer: String(o['writer'] ?? ''), serial: typeof o['serial'] === 'number' ? o['serial'] : null };
  });
}

export interface LogicRun { steps: { step: number; arrays: Record<string, JsonValue[]> }[]; check: JsonObject | null }
export function logicOf(reply: JsonObject, what: string): LogicRun {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  const steps = arr(reply['steps'], `${what}: steps`).map((s, i) => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return { step: num(o['step'], `${what}: steps[${i}].step`), arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])) };
  });
  return { steps, check: isObject(reply['check']) ? reply['check'] : null };
}

export interface Region { region: string; name: string; offset: number }
export function regionsOf(reply: JsonObject, item: string, what: string): Region[] {
  const held = obj(obj(reply['logic'], `${what}: deep_query's logic (${show(reply, 800)})`)[item], `${what}: logic.${item}`);
  return arr(obj(held['region_map'], `${what}: region_map`)['entries'], `${what}: region_map.entries`).map((e, i) => {
    const o = obj(e, `${what}: region ${i}`);
    return { region: str(o['region'], 'region'), name: str(o['name'], 'name'), offset: num(o['offset'], 'offset') };
  });
}
export function regionAt(map: Region[], region: 'reads' | 'writes', name: string): number {
  const e = map.find((x) => x.region === region && x.name === name);
  expect(e, `the region map has the ${region} entry ${name}: ${show(map, 1200)}`).toBeTruthy();
  return e!.offset;
}

export interface Codes { keys: Record<string, number>; families: Record<string, Record<string, string>> }
export function codeTable(): Codes {
  const r = spawnSync(binOf('deep-input'), ['codes'], { cwd: REPO, encoding: 'utf8', maxBuffer: 16 * MIB, timeout: 120_000, killSignal: 'SIGKILL' });
  expect(r.status, `deep-input codes prints the documented code table and exits 0; stderr: ${redact((r.stderr ?? '').slice(-600))}`).toBe(0);
  let parsed: JsonValue;
  try { parsed = JSON.parse((r.stdout ?? '').trim()) as JsonValue; } catch { parsed = (r.stdout ?? '').slice(0, 300); }
  const t = obj(parsed, 'deep-input codes: the table');
  const keys = Object.fromEntries(Object.entries(obj(t['keys'], 'the table\'s keys')).map(([k, c]) => [k, num(c, `keys.${k}`)]));
  const families = Object.fromEntries(Object.entries(obj(t['families'], 'the table\'s families')).map(([f, g]) => [f, Object.fromEntries(Object.entries(obj(g, `families.${f}`)).map(([b, s]) => [b, str(s, `families.${f}.${b}`)]))]));
  return { keys, families };
}
export function keyCode(table: Codes, code: string): number {
  const c = table.keys[code];
  expect(typeof c === 'number' && Number.isInteger(c) && c > 0, `the code table gives the physical key ${code} a code above 0 (0 keeps the declared chord), got ${String(c)}`).toBe(true);
  return c!;
}
