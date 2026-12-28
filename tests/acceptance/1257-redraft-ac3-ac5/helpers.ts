import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type V2 = [number, number];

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
export const TIMEOUT = 3_600_000;
const HOOK_TIMEOUT = 300_000;
const RUN_TIMEOUT = 1_800_000;

export const FLICKS = 705_600_000;
export const MS = FLICKS / 1000;
export const HZ = 60;
export const PERIOD = FLICKS / HZ;
export const LEAD = 2 * MS;
export const vsync = (k: number): number => k * PERIOD;
export const latch = (k: number): number => vsync(k) - LEAD;
export const atSeconds = (s: number): number => Math.round(s * FLICKS);

const ID = { 3: '#1257.fd3e2779', 5: '#1257.839013b1' } as const;
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#1257.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== ID[n]) throw Error(`criterion ${n} as this file quotes it hashes to ${id}; the issue's criterion ${n} is ${ID[n]}`);
  return `AC${n} ${id}`;
}

export const blocked = (why: string): never => expect.fail(`BLOCKED: ${why}; this is not a pass`);
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`deep-show draws a 3D export on macOS's Metal device; this is ${process.platform}`);
}

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
const redact = (text: string): string => swaps.reduce((out, [from, to]) => (from ? out.split(from).join(to) : out), text);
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
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export const fmt = (n: number): string => n.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
export const pt = (p: readonly number[]): string => `(${p.map(fmt).join(', ')})`;
export const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((x, i) => x - (b[i] ?? 0)));

const BUILD_ARGS = ['build', '--locked', '--bin', 'deep-show'];
function build(to: string): string {
  const r = spawnSync('cargo', BUILD_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return redact(`cargo ${BUILD_ARGS.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`);
  copyFileSync(join(TARGET, 'debug', 'deep-show'), to);
  return '';
}
export function useShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1257-bin-'));
    error = build(join(dir, 'deep-show'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `deep-show builds: cargo ${BUILD_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-show');
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); }, HOOK_TIMEOUT);
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1257-')); made.push(d); return d; };
}

export const SESSION = 'sess-1257';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-1257', name: 'Test agent: camera follow', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const CLOCK: JsonObject = { refresh_hz: HZ, lead: LEAD, check: MS / 2 };
const DISPLAY: V2 = [2560, 1600];
export const PANEL = 'p1';
export const DOC = (n: number): string => `01JB1257D${String(n).padStart(17, '0')}`;

export interface ScenarioOptions { reducedMotion?: boolean }
export function scenario(evidence: string, doc: string, size: V2, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: CLOCK, display: DISPLAY,
    panels: { [PANEL]: { rect: [0, 0, size[0], size[1]] } }, docs: { [doc]: { panel: PANEL } },
    ...(o.reducedMotion ? { reduced_motion: true } : {}), calls,
  };
}

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${what}: deep-show run ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : `could not run: ${r.error.message}`}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let line: JsonValue;
  try { line = JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { throw Error(`${what}: deep-show run wrote no JSON answer (exit ${String(r.status)}); stderr: ${redact((r.stderr ?? '').slice(-1500))}`); }
  const out = obj(line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario; it answered ${show(out)}`).toBe(true);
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
  input(event: JsonObject, at: number): number { return this.add({ call: 'input', panel: PANEL, event }, at); }
  click(pos: V2, at: number): number {
    const i = this.input({ type: 'down', pos: [...pos], button: 'primary' }, at);
    this.input({ type: 'up', pos: [...pos], button: 'primary' }, at + 60 * MS);
    return i;
  }
  control(control: string, value: JsonValue, at: number): number { return this.input({ type: 'control', control, value }, at); }
  move(pos: V2, at: number): number { return this.input({ type: 'move', pos: [...pos] }, at); }
  key(key: string, at: number): number { return this.input({ type: 'key', key }, at); }
  scope(at: number): number { return this.add({ call: 'scope', panel: PANEL }, at); }
  presented(at = this.last + MS): number { return this.add({ call: 'presented', panel: PANEL }, at); }
  track(doc: string, at = this.last + MS): number { return this.add({ call: 'track', doc }, at); }
  dataHash(doc: string, t: number, at = this.last + MS): number { return this.add({ call: 'eval', doc, t, data_hash: true }, at); }
  exportFrames(doc: string, out: string, rate: V2, at = this.last + MS): number { return this.add({ call: 'export', doc, out, video: { codec: 'png_seq' }, frame_rate: rate }, at); }
}

export function presented(reply: JsonObject, what: string): void {
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Pose { target: number[]; position: number[]; distance: number }
export function poseOf(camera: JsonValue | undefined, what: string): Pose {
  const c = obj(camera, `${what}: camera`);
  const list = (v: JsonValue | undefined, w: string): number[] => arr(v, w).map((x, i) => num(x, `${w}[${i}]`));
  const target = list(c['target'], `${what}: camera.target`);
  const position = list(c['position'], `${what}: camera.position`);
  return { target, position, distance: dist(position, target) };
}
export const cameraOf = (reply: JsonObject, what: string): Pose => poseOf(obj(reply['state'], `${what}: state (${show(reply, 400)})`)['camera'], what);
export function selectionOf(reply: JsonObject, what: string): string[] {
  return arr(obj(reply['state'], `${what}: state`)['selection'], `${what}: state.selection`).map(String);
}

export interface Frame { vsync: number; pose: Pose }
export function framesOf(reply: JsonObject, what: string): Frame[] {
  expect(reply['code'], `${what}: the presented call answers: ${show(reply, 600)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => {
    const o = obj(f, `${what}: frames[${i}]`);
    return { vsync: num(o['vsync'], `${what}: frames[${i}].vsync`), pose: poseOf(o['camera'], `${what}: frames[${i}]`) };
  });
}
export function onScreen(frames: Frame[], v: number): Frame | undefined {
  let shown: Frame | undefined;
  for (const f of frames) if (f.vsync <= v && (!shown || f.vsync >= shown.vsync)) shown = f;
  return shown;
}
