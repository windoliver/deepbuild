import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
  PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'],
};
const MIB = 1024 * 1024;

export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 1_800_000;

export const AC = { 1: '#413.e9c7c65c' } as const;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
const MS = FLICKS / 1000;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v, `${what} is a number: ${show(v, 200)}`).toBe('number');
  return v as number;
}
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
let binsDir = '';
let showBuild: { bin: string; error: string } | null = null;
function buildShow(): { bin: string; error: string } {
  if (showBuild) return showBuild;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-413r-bins-'));
  const bin = join(binsDir, exe('deep-show'));
  const error = cargo(['build', '--locked', '--bin', 'deep-show'], REPO, {});
  if (error === '') copyFileSync(join(TARGET, 'debug', exe('deep-show')), bin);
  showBuild = { bin, error };
  return showBuild;
}
export function prebuild(): void {
  beforeAll(() => { buildShow(); assembler(); }, BUILD_TIMEOUT);
}
export function deepShow(): string {
  const out = buildShow();
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, 'deep-show builds on this host: cargo build --locked --bin deep-show').toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; showBuild = null; });

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-413-redraft-6075-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const error = cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, { CARGO_TARGET_DIR: WAT_TARGET });
  if (error) blocked(`#544's assembler (tests/acceptance/544/wat) didn't build: ${error}`);
  watBin = join(WAT_TARGET, 'debug', exe('acceptance-544-wat'));
  return watBin;
}
export function assemble(name: string, text: string): Program {
  const dir = mkdtempSync(join(tmpdir(), 'deep-413r-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${run.stderr.slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    return { name, bytes, sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-413r-')); made.push(d); return d; };
}

export const SESSION = 'sess-413';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-413', name: 'Claude Code: pack programs', process: { pid: 4300, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4300, ppid: 1, start: 1_000 }];
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
export const DOC = (n: number): string => `01JB413R${String(n).padStart(18, '0')}`;
export const PACK_ID = 'acme/ui';
export const PACK_VERSION = '1.0.0';
export const PACK_AT = `${PACK_ID}@${PACK_VERSION}`;

export function scenario(evidence: string, doc: string, packDir: string, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 480, 240] } }, docs: { [doc]: { panel: 'p1' } },
    clock: CLOCK, display: [1600, 900], packs: [{ id: PACK_ID, dir: packDir }], ...(planted ? { planted } : {}), calls,
  };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const tag = typeof sc['planted'] === 'string' ? `${what} (planted ${sc['planted']})` : what;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${tag}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${tag}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${tag}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${tag}: the answer`);
  expect(out['ok'], `${tag}: deep-show run answers the scenario ok; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${tag}: replies`).map((x, i) => obj(x, `${tag}: replies[${i}]`));
  expect(list.length, `${tag}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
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
  present(doc: string, document: JsonObject): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1);
  }
  press(code: string, at: number): number {
    const i = this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key: code, phase: 'down' } }, at);
    this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key: code, phase: 'up' } }, at + STEP / 2);
    return i;
  }
  logic(doc: string, steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...more }, this.last + STEP); }
}

export function presented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}
export interface Entry { control: string; t: number; value: JsonValue }
export function appendedOf(reply: JsonObject, what: string): Entry[] {
  return arr(reply['appended'], `${what}: appended (${show(reply, 600)})`).map((e, i) => {
    const o = obj(e, `${what}: appended[${i}]`);
    return { control: String(o['control'] ?? ''), t: num(o['t'], `${what}: appended[${i}].t`), value: o['value'] ?? null };
  });
}
export const firstReading = (t: number): number => Math.ceil(t / STEP);

export interface LogicStep { step: number; hash: JsonObject; arrays: Record<string, JsonValue[]> }
export interface LogicRun { steps: LogicStep[]; track: JsonObject[]; checkpoints: JsonObject; seeks: JsonObject[]; check: JsonObject | null }
export function stepsOf(v: JsonValue | undefined, what: string): LogicStep[] {
  return arr(v, `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return {
      step: num(o['step'], `${what}: steps[${i}].step`),
      hash: isObject(o['hash']) ? o['hash'] : {},
      arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])),
    };
  });
}
export function logicOf(reply: JsonObject, what: string): LogicRun {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  return {
    steps: stepsOf(reply['steps'], what),
    track: arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`)),
    checkpoints: isObject(reply['checkpoints']) ? reply['checkpoints'] : {},
    seeks: Array.isArray(reply['seeks']) ? reply['seeks'].filter(isObject) : [],
    check: isObject(reply['check']) ? reply['check'] : null,
  };
}
export function arrayAt(steps: readonly LogicStep[], k: number, name: string): JsonValue[] | null {
  return steps.find((s) => s.step === k)?.arrays[name] ?? null;
}
export function deepHashes(run: LogicRun, item: string): Record<number, string> {
  const list = run.checkpoints[item];
  const out: Record<number, string> = {};
  for (const c of Array.isArray(list) ? list.filter(isObject) : []) {
    if (typeof c['step'] === 'number' && typeof c['deep_hash'] === 'string') out[c['step']] = c['deep_hash'];
  }
  return out;
}
