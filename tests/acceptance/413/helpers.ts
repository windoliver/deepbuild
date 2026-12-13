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

export const AC = {
  1: '#413.e9c7c65c',
  2: '#413.61382fde',
  3: '#413.e465d3ab',
  4: '#413.6b8b3650',
} as const;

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
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${show(v, 200)}`).toBe('string');
  return v as string;
}
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp[], what: string): void {
  expect(failures.length, `${what} fails`).toBeGreaterThan(0);
  for (const re of named) expect(failures.some((f) => re.test(f)), `${what} fails naming ${re}: ${failures.join(' | ')}`).toBe(true);
}
export function strings(v: JsonValue | undefined): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (isObject(v)) return Object.entries(v).flatMap(([k, x]) => [k, ...strings(x)]);
  return [];
}
export const mentions = (v: JsonValue | undefined, text: string): boolean => strings(v).some((s) => s.includes(text));

export type Bin = 'deep-show' | 'deep-logic';
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
let binsDir = '';
const built = new Map<Bin, { bin: string; error: string }>();
function build(name: Bin): { bin: string; error: string } {
  const known = built.get(name);
  if (known) return known;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-413-bins-'));
  const bin = join(binsDir, exe(name));
  const error = cargo(['build', '--locked', '--bin', name], REPO, {});
  if (error === '') copyFileSync(join(TARGET, 'debug', exe(name)), bin);
  const out = { bin, error };
  built.set(name, out);
  return out;
}
export function prebuild(...names: Bin[]): void {
  beforeAll(() => { for (const n of names) build(n); assembler(); }, BUILD_TIMEOUT);
}
export function binOf(name: Bin): string {
  const out = build(name);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `${name} builds on this host: cargo build --locked --bin ${name}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export interface Program { name: string; bytes: Buffer; sha: string; b64: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-413-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const error = cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, { CARGO_TARGET_DIR: WAT_TARGET });
  if (error) blocked(`#544's assembler (tests/acceptance/544/wat) didn't build: ${error}`);
  watBin = join(WAT_TARGET, 'debug', exe('acceptance-544-wat'));
  return watBin;
}
const assembled = new Map<string, Program>();
export function assemble(name: string, text: string): Program {
  const known = assembled.get(`${name}\n${text}`);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'deep-413-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${run.stderr.slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    const p = { name, bytes, sha: sha256(bytes), b64: bytes.toString('base64') };
    assembled.set(`${name}\n${text}`, p);
    return p;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-413-')); made.push(d); return d; };
}

export const SESSION = 'sess-413';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-413', name: 'Claude Code: pack programs', process: { pid: 4300, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4300, ppid: 1, start: 1_000 }];
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
export const DOC = (n: number): string => `01JB413D${String(n).padStart(18, '0')}`;
export const PATCH = (n: number): string => `01JB413P${String(n).padStart(18, '0')}`;
export const PACK_ID = 'acme/ui';
export const PACK_VERSION = '1.0.0';
export const PACK_AT = `${PACK_ID}@${PACK_VERSION}`;

export interface ShowRun { planted?: string; metering?: JsonObject }
export function scenario(evidence: string, docs: string[], packDir: string, calls: JsonObject[], planted?: string): JsonObject {
  const panels: JsonObject = {};
  const docMap: JsonObject = {};
  docs.forEach((d, i) => { panels[`p${i + 1}`] = { rect: [0, 0, 480, 240] }; docMap[d] = { panel: `p${i + 1}` }; });
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs: docMap, clock: CLOCK, display: [1600, 900],
    packs: [{ id: PACK_ID, dir: packDir }], ...(planted ? { planted } : {}), calls,
  };
}
export function runShow(bin: string, sc: JsonObject, what: string, metering?: JsonObject): JsonObject[] {
  const tag = typeof sc['planted'] === 'string' ? `${what} (planted ${sc['planted']})` : what;
  let recordDir = '';
  const args = ['run'];
  if (metering) {
    recordDir = mkdtempSync(join(tmpdir(), 'deep-413-metering-'));
    writeFileSync(join(recordDir, 'metering.json'), `${JSON.stringify(metering)}\n`);
    args.push('--metering', join(recordDir, 'metering.json'));
  }
  try {
    const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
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
  } finally {
    if (recordDir) rmSync(recordDir, { recursive: true, force: true });
  }
}
export function runLogic(bin: string, lines: JsonObject[], what: string): JsonObject[] {
  const r = spawnSync(bin, [], { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-logic exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const out = stdout.split('\n').filter((l) => l !== '').map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
  expect(out.length, `${what}: one reply per line`).toBe(lines.length);
  return out;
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
  present(doc: string, document: JsonObject): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1);
  }
  press(code: string, at: number): number {
    const i = this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key: code, phase: 'down' } }, at);
    this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key: code, phase: 'up' } }, at + STEP / 2);
    return i;
  }
  wheel(pos: [number, number], at: number): number {
    return this.add({ call: 'input', panel: 'p1', event: { type: 'scroll', phase: 'change', pos, delta: [0, 1], unit: 'line' } }, at);
  }
  logic(doc: string, steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...more }, this.last + STEP); }
  spatial(doc: string, t: number): number {
    return this.add({ call: 'spatial', doc, t, queries: [{ box: { min: [-100_000, -100_000, -1], max: [100_000, 100_000, 1] } }] }, this.last + STEP);
  }
  query(doc: string, item: string): number {
    return this.add({ call: 'deep_query', session: SESSION, doc, what: 'logic', items: [item], steps: [0] }, this.last + STEP);
  }
  patch(doc: string, id: string, base: number, ops: JsonObject[]): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, patch: { patch: id, doc, base, reason: 'a #413 test patch', ops } }, this.last + STEP);
  }
  packs(): number { return this.add({ call: 'packs' }, this.last + STEP); }
  ceilings(): number { return this.add({ call: 'deep_kinds', op: 'step_ceilings' }, this.last + STEP); }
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

export interface LogicStep { step: number; hash: JsonObject; arrays: Record<string, JsonValue[]>; fuel: JsonObject }
export interface LogicRun { steps: LogicStep[]; track: JsonObject[]; checkpoints: JsonObject; seeks: JsonObject[]; check: JsonObject | null }
export function logicOf(reply: JsonObject, what: string): LogicRun {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  const steps = arr(reply['steps'], `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return {
      step: num(o['step'], `${what}: steps[${i}].step`),
      hash: isObject(o['hash']) ? o['hash'] : {},
      arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])),
      fuel: isObject(o['fuel']) ? o['fuel'] : {},
    };
  });
  return {
    steps,
    track: arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`)),
    checkpoints: isObject(reply['checkpoints']) ? reply['checkpoints'] : {},
    seeks: Array.isArray(reply['seeks']) ? reply['seeks'].filter(isObject) : [],
    check: isObject(reply['check']) ? reply['check'] : null,
  };
}
export function arrayAt(run: LogicRun, k: number, name: string): JsonValue[] | null {
  return run.steps.find((s) => s.step === k)?.arrays[name] ?? null;
}
export function deepHashes(run: LogicRun, item: string): Record<number, string> {
  const list = run.checkpoints[item];
  const out: Record<number, string> = {};
  for (const c of Array.isArray(list) ? list.filter(isObject) : []) {
    if (typeof c['step'] === 'number' && typeof c['deep_hash'] === 'string') out[c['step']] = c['deep_hash'];
  }
  return out;
}

export interface Issue { code: string; severity: string; ids: string[]; raw: JsonObject }
export function issuesOf(reply: JsonObject, what: string): Issue[] {
  return arr(reply['issues'] ?? [], `${what}: issues`).map((v, i) => {
    const o = obj(v, `${what}: issues[${i}]`);
    return { code: String(o['code'] ?? ''), severity: String(o['severity'] ?? ''), ids: Array.isArray(o['ids']) ? o['ids'].map(String) : [], raw: o };
  });
}
export interface PackRow { state: string; issues: Issue[] }
export function packRowOf(reply: JsonObject, what: string): PackRow {
  const rows = arr(reply['packs'], `${what}: packs`).map((v, i) => obj(v, `${what}: packs[${i}]`))
    .filter((r) => r['pack'] === PACK_ID && String(r['version'] ?? '') === PACK_VERSION);
  expect(rows.length, `${what}: the packs reply has one row for ${PACK_AT}: ${show(reply)}`).toBe(1);
  const row = rows[0]!;
  return { state: String(row['state'] ?? row['outcome'] ?? ''), issues: issuesOf(row, `${what}: ${PACK_AT}`) };
}
