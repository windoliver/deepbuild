import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';
import { FLICKS, STEP, sha256, type JsonObject, type JsonValue, type Program } from './fixtures.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

export const REPO = join(import.meta.dirname, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;
const RUN_TIMEOUT = 1_800_000;

export const TAG = {
  1: '#5878.e6cc81d2', 2: '#5878.96ca4427', 3: '#5878.559b790f', 4: '#5878.19fbce95',
  5: '#5878.c85e1b74', 6: '#5878.20bc9274', 7: '#5878.d4568a34', 8: '#5878.ebacd606',
} as const;
export const ac = (n: keyof typeof TAG): string => `AC${n} ${TAG[n]}`;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
export const redact = (text: string): string => swaps.reduce((out, [from, to]) => out.split(from).join(to), text);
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
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 600)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}

type Bin = 'deep-show' | 'deep-gpu';
let binsDir = '';
const built = new Map<Bin, { bin: string; error: string }>();
function build(name: Bin): { bin: string; error: string } {
  const known = built.get(name);
  if (known) return known;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-5878-bins-'));
  const bin = join(binsDir, name);
  const run = spawnSync('cargo', ['build', '--locked', '--bin', name], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB,
    env: { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...process.env, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}) },
  });
  const error = run.error ? `cargo could not run: ${run.error.message}` : run.status === 0 ? '' : redact((run.stderr ?? '').slice(-4000));
  if (error === '') copyFileSync(join(TARGET, 'debug', name), bin);
  const out = { bin, error };
  built.set(name, out);
  return out;
}
export function prebuild(...names: Bin[]): void {
  beforeAll(() => { for (const n of names) build(n); });
}
export function binOf(name: Bin): string {
  const { bin, error } = build(name);
  if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
  expect(error, `${name} builds on this host: cargo build --locked --bin ${name}`).toBe('');
  return bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-5878-')); made.push(d); return d; };
}
export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
export const getEvidence = (evidence: string, h: string): Buffer => readFileSync(join(evidence, h.slice(0, 2), h.slice(2)));

function answered(bin: string, input: JsonObject, calls: number, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: exits 0 (${r.signal ?? 'no signal'}); stdout: ${redact(stdout.slice(0, 800))}; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = obj(JSON.parse(stdout) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: takes the scenario; it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply a call`).toBe(calls);
  return list;
}
export const runGpu = (out: string, calls: JsonObject[], what: string): JsonObject[] => answered(binOf('deep-gpu'), { out, calls }, calls.length, what);

const SESSION = 'sess-5878';
export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  constructor(readonly doc: string) {}
  private add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, Math.round(at));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  present(document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc: this.doc, document, include: ['issues'] }, 1); }
  input(event: JsonObject, step: number): number { return this.add({ call: 'input', panel: 'p1', event }, step * STEP); }
  key(code: string, key: string, step: number): void {
    this.input({ type: 'key', code, key, phase: 'down' }, step);
    this.input({ type: 'key', code, key, phase: 'up' }, step + 0.5);
  }
  click(pos: [number, number], step: number): void {
    this.input({ type: 'down', pos }, step);
    this.input({ type: 'up', pos }, step + 0.5);
  }
  logic(steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc: this.doc, steps, ...more }, Math.max(this.last + STEP, (steps + 1) * STEP)); }
  evaluate(step: number, more: JsonObject = {}): number { return this.add({ call: 'eval', doc: this.doc, t: step * STEP, full_hash: true, ...more }, this.last + STEP); }
  export(more: JsonObject): number { return this.add({ call: 'export', doc: this.doc, ...more }, this.last + STEP); }
}
export interface ScenarioOptions { size: [number, number]; programs: Program[]; planted?: string }
export function runShow(evidence: string, s: Script, o: ScenarioOptions, what: string): JsonObject[] {
  for (const p of o.programs) putEvidence(evidence, p.bytes);
  return answered(binOf('deep-show'), {
    evidence, sessions: { [SESSION]: { thread: 'thread-5878', name: 'Test agent: couch play', process: { pid: 4100, start: 1_000 } } },
    processes: [
      { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
      { pid: 4100, ppid: 3001, start: 1_000 },
    ],
    panels: { p1: { rect: [0, 0, ...o.size] } }, docs: { [s.doc]: { panel: 'p1' } }, display: [1600, 900],
    clock: { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 }, ...(o.planted ? { planted: o.planted } : {}), calls: s.calls,
  }, s.calls.length, what);
}

export const errorsOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).filter((i) => i['severity'] === 'error');
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented; its issues: ${show(errorsOf(reply), 2500)}`).toBe('presented');
  expect(errorsOf(reply).map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface LogicRun { track: JsonObject[]; steps: { step: number; arrays: JsonObject }[]; hashes: Record<number, string> }
export function logicOf(reply: JsonObject, what: string): LogicRun {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply)}`).toBeUndefined();
  return {
    track: arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`)),
    steps: arr(reply['steps'], `${what}: steps`).map((s, i) => { const o = obj(s, `${what}: steps[${i}]`); return { step: Number(o['step']), arrays: obj(o['arrays'], `${what}: arrays`) }; }),
    hashes: hashesOf(obj(reply['checkpoints'], `${what}: checkpoints`)['level'], what),
  };
}
export function hashesOf(list: JsonValue | undefined, what: string, key: 'deep_hash' | 'hash' = 'deep_hash'): Record<number, string> {
  return Object.fromEntries(arr(list, `${what}: the level's checkpoints`).map((c, i) => { const o = obj(c, `${what}: checkpoint ${i}`); return [Number(o['step']), str(o[key], `${what}: checkpoint ${i}'s ${key}`)]; }));
}
export function level(run: LogicRun, step: number, name: string): number[] {
  const a = run.steps.find((s) => s.step === step)?.arrays[`level.${name}`];
  expect(Array.isArray(a), `step ${step} holds level.${name}, got ${show(a, 300)}`).toBe(true);
  return a as number[];
}
export const firstStep = (run: LogicRun, holds: (arrays: JsonObject) => boolean): number | null => run.steps.find((s) => holds(s.arrays))?.step ?? null;
export const seatOf = (arrays: JsonObject, player: number): number => (arrays['level.seats'] as number[])[player - 1]!;
