import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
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
export const TIMEOUT = 900_000;
const RUN_TIMEOUT = 600_000;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const MS = FLICKS / 1000;
export const atStep = (k: number): number => Math.round(k * STEP);
export const atSeconds = (s: number): number => Math.round(s * FLICKS);

export const ID = {
  1: '#1186.e2b7c88f',
  2: '#1186.28f81ca0',
  3: '#1186.ca702c1f',
  4: '#1186.f4c295fb',
  5: '#1186.fc83893a',
  6: '#1186.d7d1556c',
  7: '#1186.9f8327d1',
  8: '#1186.29d25974',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#1186.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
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

export type Build = 'clip' | 'plain' | 'no-camera';
export const CLIP_FEATURE = 'camera-clip';
export const NO_CAMERA_FEATURE = 'test-leave-out-camera-backend';
const FEATURES: Record<Build, string[]> = { clip: [CLIP_FEATURE], plain: [], 'no-camera': [NO_CAMERA_FEATURE] };
const SHOW = 'deep-show';
export function declared(feature: string): boolean {
  const manifest = readFileSync(join(REPO, 'crates', 'deep-show', 'Cargo.toml'), 'utf8');
  return new RegExp(`^${feature.replace(/-/g, '\\-')}\\s*=`, 'm').test(manifest);
}
export const buildArgs = (b: Build, release = false): string[] => [
  'build', '--locked', ...(release ? ['--release'] : []), '-p', SHOW, '--bin', SHOW, ...(FEATURES[b].length ? ['--features', FEATURES[b].join(',')] : []),
];
export const buildCommand = (b: Build, release = false): string => `cargo ${buildArgs(b, release).join(' ')}`;
export interface CargoRun { status: number | null; stderr: string; error: string }
export function cargo(args: string[], cwd = REPO): CargoRun {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return { status: null, stderr: '', error: `cargo could not run: ${run.error.message}` };
  const stderr = redact(run.stderr ?? '');
  if (run.status !== 0) return { status: run.status, stderr, error: `cargo ${args.join(' ')} failed:\n${stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|was not used|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}` };
  return { status: 0, stderr, error: '' };
}
let binsDir = '';
const built = new Map<string, { bin: string; error: string }>();
function build(b: Build): { bin: string; error: string } {
  const known = built.get(b);
  if (known) return known;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-1186-bins-'));
  const bin = join(binsDir, `${SHOW}-${b}`);
  const missing = FEATURES[b].filter((f) => !declared(f));
  const error = missing.length
    ? `deep-show declares no cargo feature ${missing.join(', ')} (README: Builds), so \`${buildCommand(b)}\` can't build`
    : cargo(buildArgs(b)).error;
  if (error === '') copyFileSync(join(TARGET, 'debug', SHOW), bin);
  const out = { bin, error };
  built.set(b, out);
  return out;
}
export function prebuild(...list: Build[]): void {
  beforeAll(() => { for (const n of list) build(n); }, BUILD_TIMEOUT);
}
export function binOf(b: Build): string {
  const out = build(b);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `${SHOW} (${b}) builds on this host: ${buildCommand(b)}`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-1186-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const copy = mkdtempSync(join(tmpdir(), 'deep-1186-assembler-'));
  try {
    mkdirSync(join(copy, 'src'));
    copyFileSync(join(WAT_DIR, 'Cargo.toml'), join(copy, 'Cargo.toml'));
    copyFileSync(join(WAT_DIR, 'src', 'main.rs'), join(copy, 'src', 'main.rs'));
    const lock = readFileSync(join(WAT_DIR, 'Cargo.lock'), 'utf8').split(/\n(?=\[\[)/).filter((block) => !block.startsWith('[[patch.unused]]')).join('\n').replace(/\n*$/, '\n');
    writeFileSync(join(copy, 'Cargo.lock'), lock);
    const run = spawnSync('cargo', ['build', '--locked'], { cwd: copy, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, CARGO_TARGET_DIR: WAT_TARGET } });
    if (run.status !== 0) blocked(`#544's assembler (tests/acceptance/544/wat, built from a copy outside the checkout) didn't build: ${redact((run.stderr ?? '').slice(-2000))}`);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
  watBin = join(WAT_TARGET, 'debug', 'acceptance-544-wat');
  return watBin;
}
export function assemble(name: string, text: string): Program {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1186-wat-'));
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
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1186-')); made.push(d); return d; };
}

export const CLIP = join(REPO, 'tests', 'fixtures', 'hands@1', 'open-fist-pinch.mov');
export const CLIP_SECONDS = 20;
export const CLIP_FPS = 30;
export const CLIP_SIZE: [number, number] = [1280, 720];

function ffmpeg(args: string[], what: string): void {
  const run = spawnSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', maxBuffer: 64 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') blocked(`${what} needs ffmpeg on PATH (Homebrew's ffmpeg), which this machine lacks`);
  if (run.status !== 0) throw Error(`${what}: ffmpeg ${args.join(' ')} failed: ${redact((run.stderr ?? '').slice(-1500))}`);
}
export function mirrorClip(dir: string): string {
  const out = join(dir, 'open-fist-pinch.mirror.mov');
  ffmpeg(['-i', CLIP, '-vf', 'hflip', '-c:v', 'mjpeg', '-q:v', '2', '-an', out], 'the clip\'s mirror image');
  return out;
}
export function framesOf(file: string, dir: string, every: number, what: string): string[] {
  const out = mkdtempSync(join(dir, 'frames-'));
  ffmpeg(['-i', file, '-vf', `select=not(mod(n\\,${every}))`, '-vsync', 'vfr', join(out, 'f%05d.png')], what);
  return readdirSync(out).sort().map((f) => join(out, f));
}
export function pngOfJpeg(jpeg: Buffer, dir: string, what: string): Buffer {
  const file = join(dir, `${sha256(jpeg).slice(0, 16)}.jpg`);
  const png = `${file}.png`;
  writeFileSync(file, jpeg);
  ffmpeg(['-i', file, png], what);
  return readFileSync(png);
}

export const SESSION = 'sess-1186';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-1186', name: 'Test agent: hands from the camera', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const CLOCK: JsonObject = { lead: 2 * MS, check: MS / 2 };
export const WINDOW: [number, number] = [1512, 982];
const DISPLAY: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' };
export const DOC = (n: number): string => `01JB1186${String(n).padStart(18, '0')}`;
export type Rect = [number, number, number, number];
export const P1: Rect = [0, 0, 480, 240];
export const P2: Rect = [480, 0, 480, 240];
export const P3: Rect = [960, 0, 480, 240];
export const CARD_ASK = 'ask:01JB1186A000000000000001';
export const CARD_OPTIONS = [{ id: 'yes', label: 'Apply' }, { id: 'no', label: 'Not now' }];
export const CAMERA_UUID = 'CAMERA-CLIP-1186';
export const clipCamera = (file: string, mirrored = false): JsonObject => ({ kind: 'camera', uuid: CAMERA_UUID, backend: 'camera.clip', file, mirrored });

export interface ScenarioOptions { panels?: Record<string, Rect>; cardAt?: number | undefined; camera?: JsonObject | null; state?: string }
export function scenario(evidence: string, docs: Record<string, string>, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  const panels = o.panels ?? { p1: P1 };
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: CLOCK, displays: [DISPLAY], window: WINDOW,
    panels: Object.fromEntries(Object.entries(panels).map(([id, rect]) => [id, { rect }])),
    docs: Object.fromEntries(Object.entries(docs).map(([doc, panel]) => [doc, { panel }])),
    ...(o.camera ? { devices: [o.camera], permissions: { camera: 'granted', microphone: 'denied' } } : {}),
    ...(o.state ? { state: o.state } : {}),
    ...(o.cardAt !== undefined ? { card: { ask: CARD_ASK, question: 'Apply the migration to the staging database?', options: CARD_OPTIONS, size: [420, 220], at: o.cardAt } } : {}),
    calls,
  };
}

export interface Answer { status: number | null; signal: string | null; line: JsonValue; stdout: string; stderr: string }
export function answerShow(bin: string, args: string[], sc: JsonObject, what: string, env: NodeJS.ProcessEnv = {}): Answer {
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL', env: { ...process.env, ...env } });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show ${args.join(' ')} did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  const stdout = r.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '');
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = String(line); }
  return { status: r.status, signal: r.signal, line, stdout: redact(stdout.slice(0, 800)), stderr: redact((r.stderr ?? '').slice(-1500)) };
}
export const SURFACE = 'holds this suite\'s camera device, calls and fields (README: The surface under test)';
export interface RunOptions { planted?: string | undefined; build?: Build; env?: NodeJS.ProcessEnv }
export function runShow(sc: JsonObject, what: string, o: RunOptions = {}): JsonObject[] {
  const args = o.planted ? ['run', '--planted', o.planted] : ['run'];
  const a = answerShow(binOf(o.build ?? 'clip'), args, sc, what, o.env);
  expect(a.status, `${what}: deep-show ${args.join(' ')} exits 0 (${a.signal ?? 'no signal'}); stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(0);
  const out = obj(a.line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show ${args.join(' ')} takes the scenario (ok: true), which ${SURFACE}; it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export interface SealRefusal { registry: string; entries: string[]; rules: string[]; raw: JsonObject }
export function sealRefusalOf(planted: string, what: string, build: Build = 'plain'): SealRefusal {
  const a = answerShow(binOf(build), ['run', '--planted', planted], { evidence: tmpdir(), calls: [{ call: 'registry' }] }, what);
  expect(a.status, `${what}: the startup with --planted ${planted} exits 2 with the seal's refusal; stdout: ${a.stdout}; stderr: ${a.stderr}`).toBe(2);
  const raw = obj(a.line, `${what}: the refusal`);
  expect([raw['ok'], raw['code']], `${what}: the line is the seal's refusal, not a startup that doesn't know the plant: ${show(raw)}`).toEqual([false, 'seal_refused']);
  const strings = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : []);
  return { registry: typeof raw['registry'] === 'string' ? raw['registry'] : '', entries: strings(raw['entries']), rules: strings(raw['rules']), raw };
}

export const hex = (bytes: number[]): string => Buffer.from(bytes.map((b) => b & 255)).toString('hex');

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
  present(doc: string, document: JsonObject, at = 1): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, at); }
  input(event: JsonObject, at: number, panel = 'p1', more: JsonObject = {}): number { return this.add({ call: 'input', panel, event, ...more }, at); }
  press(control: string, at: number, panel = 'p1', more: JsonObject = {}): number {
    const i = this.input({ type: 'down', pos: [24, 24], button: 'primary', aim: { camera: control } }, at, panel, more);
    this.input({ type: 'up', pos: [24, 24], button: 'primary' }, at + 1, panel, more);
    return i;
  }
  click(pos: readonly number[], at: number, panel = 'p1'): number {
    const i = this.input({ type: 'down', pos: [...pos], button: 'primary' }, at, panel);
    this.input({ type: 'up', pos: [...pos], button: 'primary' }, at + 1, panel);
    return i;
  }
  camera(at = this.last + MS, more: JsonObject = {}): number { return this.add({ call: 'camera_state', ...more }, at); }
  track(doc: string, at = this.last + MS): number { return this.add({ call: 'track', doc }, at); }
  logic(doc: string, steps: number, more: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...more }, this.last + MS); }
  bridge(plugin: string, payload: JsonObject, at: number): number { return this.add({ call: 'bridge', plugin, payload }, at); }
  call(c: JsonObject, at = this.last + MS): number { return this.add(c, at); }
}

export function errorsOf(reply: JsonObject): JsonObject[] {
  return (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i): i is JsonObject => isObject(i) && i['severity'] === 'error');
}
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented; the reply: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errorsOf(reply).map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Hand { hand: number; side: number; score: number; flags: number; aspect: number; points: { x: number; y: number; z: number }[] }
export interface Entry { control: string; t: number; step: number; seq: number; value: JsonValue; bytes: string | null; writer: string; plugin: string | null; serial: number | null; raw: JsonObject }
export function entriesOf(list: JsonValue | undefined, what: string): Entry[] {
  return arr(list, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const t = num(o['t'], `${what}[${i}].t`);
    return {
      control: String(o['control'] ?? ''), t, step: t / STEP, seq: typeof o['seq'] === 'number' ? o['seq'] : -1, value: o['value'] ?? null,
      bytes: typeof o['bytes'] === 'string' ? o['bytes'] : null, writer: String(o['writer'] ?? ''),
      plugin: typeof o['plugin'] === 'string' ? o['plugin'] : null, serial: typeof o['serial'] === 'number' ? o['serial'] : null, raw: o,
    };
  });
}
export function handOf(e: Entry): Hand | null {
  const v = e.value;
  if (!isObject(v) || !Array.isArray(v['points'])) return null;
  const n = (k: string): number => (typeof v[k] === 'number' ? (v[k] as number) : NaN);
  const points = (v['points'] as JsonValue[]).map((p) => (isObject(p) ? { x: Number(p['x']), y: Number(p['y']), z: Number(p['z']) } : { x: NaN, y: NaN, z: NaN }));
  return { hand: n('hand'), side: n('side'), score: n('score'), flags: n('flags'), aspect: n('aspect'), points };
}
export const lost = (h: Hand): boolean => (h.flags & 1) === 1;
export const named = (e: Entry): string => `the hands@1 entry seq ${e.seq} (control ${e.control}, step ${Number.isInteger(e.step) ? e.step : e.step.toFixed(3)}, writer ${e.writer}${e.plugin ? `, plugin ${e.plugin}` : ''}, serial ${String(e.serial)})`;
export interface Held { hash: string; entries: Entry[]; raw: JsonObject[] }
export function trackOf(reply: JsonObject, what: string): Held {
  expect(reply['code'], `${what}: the track call answers: ${show(reply, 600)}`).toBeUndefined();
  const raw = arr(reply['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`));
  return { hash: str(reply['hash'], `${what}: hash`), entries: entriesOf(raw, `${what}: track`), raw };
}
export const on = (h: Held, control: string): Entry[] => h.entries.filter((e) => e.control === control);

export interface LogicStep { step: number; arrays: Record<string, JsonValue[]>; raw: JsonObject }
export function logicOf(reply: JsonObject, what: string): LogicStep[] {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  return arr(reply['steps'], `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return { step: num(o['step'], `${what}: steps[${i}].step`), arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])), raw: o };
  });
}
export function numbersAt(steps: LogicStep[], k: number, name: string): number[] {
  const a = steps.find((s) => s.step === k)?.arrays[name];
  const flat = Array.isArray(a) ? (a as JsonValue[]).flat(2) : null;
  expect(flat !== null && flat.every((v) => typeof v === 'number'), `step ${k} holds ${name} as numbers, got ${show(a as JsonValue | undefined, 300)}`).toBe(true);
  return flat as number[];
}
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

export interface CameraState { state: string; piece: JsonValue; transcript: { event: string; t: number; cause: string; serial: JsonValue }[]; indicator: { system: JsonValue; app: JsonValue; piece: JsonValue }; raw: JsonObject }
export function cameraOf(reply: JsonObject, what: string): CameraState {
  expect(reply['code'], `${what}: camera_state answers (README: camera_state): ${show(reply, 600)}`).toBeUndefined();
  const c = obj(reply['camera'], `${what}: camera`);
  const i = obj(reply['indicator'], `${what}: indicator`);
  const transcript = arr(c['transcript'], `${what}: camera.transcript`).map((x, k) => {
    const o = obj(x, `${what}: camera.transcript[${k}]`);
    return { event: String(o['event']), t: num(o['t'], `${what}: camera.transcript[${k}].t`), cause: String(o['cause'] ?? ''), serial: o['serial'] ?? null };
  });
  return { state: str(c['state'], `${what}: camera.state`), piece: c['piece'] ?? null, transcript, indicator: { system: i['system'] ?? null, app: i['app'] ?? null, piece: i['piece'] ?? null }, raw: reply };
}

export function referenceMac(): string {
  const listed = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-show', 'reference-macs.json'), 'utf8')) as string[];
  if (process.platform !== 'darwin') return `this is ${process.platform}, not a reference Mac (${listed.join(', ')})`;
  const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim();
  return listed.includes(model) ? '' : `this Mac is a ${model}, not a reference Mac (${listed.join(', ')}, crates/deep-show/reference-macs.json)`;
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
export function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!;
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

export const MARKS: Rgb[] = [[0xd8, 0x1e, 0x1e], [0x1e, 0x9a, 0x3c], [0x1e, 0x46, 0xd8], [0xf0, 0xd2, 0x1e]];
export const markAt = (x: number, y: number): number => (x + 2 * y + ((x * y) % 3)) % 4;
const TOLERANCE = 60;
const near = (r: number, g: number, b: number, c: Rgb): boolean => Math.abs(r - c[0]) <= TOLERANCE && Math.abs(g - c[1]) <= TOLERANCE && Math.abs(b - c[2]) <= TOLERANCE;
const RED_CELLS = (mirrored: boolean): [number, number][] => {
  const out: [number, number][] = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (markAt(x, y) === 0) out.push([mirrored ? 3 - x : x, y]);
  return out;
};
export function patternIn(im: Image): string | null {
  const { width, height, rgba } = im;
  const red = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && near(rgba[(y * width + x) * 4]!, rgba[(y * width + x) * 4 + 1]!, rgba[(y * width + x) * 4 + 2]!, MARKS[0]!);
  const at = (x: number, y: number, c: Rgb): boolean => {
    const xi = Math.floor(x); const yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= width || yi >= height) return false;
    const o = (yi * width + xi) * 4;
    return near(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!, c);
  };
  let corners = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!red(x, y) || red(x - 1, y) || red(x, y - 1)) continue;
    if (++corners > 20_000) return null;
    for (const mirrored of [false, true]) for (const [cx, cy] of RED_CELLS(mirrored)) for (let s = 2; s <= 64; s++) {
      const ox = x - cx * s; const oy = y - cy * s;
      let all = true;
      for (let gy = 0; gy < 4 && all; gy++) for (let gx = 0; gx < 4 && all; gx++) {
        const want = MARKS[markAt(mirrored ? 3 - gx : gx, gy)]!;
        all = at(ox + (gx + 0.5) * s, oy + (gy + 0.5) * s, want);
      }
      if (all) return `the ${4 * s} × ${4 * s} px pattern${mirrored ? ', mirrored,' : ''} at (${ox}, ${oy})`;
    }
  }
  return null;
}
export function patternInRaw(bytes: Buffer): string | null {
  for (const bpp of [3, 4]) for (const order of ['rgb', 'bgr'] as const) for (let offset = 0; offset < bpp; offset++) {
    let mark = -1; let run = 0;
    for (let i = offset; i + 2 < bytes.length; i += bpp) {
      const r = order === 'rgb' ? bytes[i]! : bytes[i + 2]!; const g = bytes[i + 1]!; const b = order === 'rgb' ? bytes[i + 2]! : bytes[i]!;
      const hit = MARKS.findIndex((c) => near(r, g, b, c));
      if (hit === mark) { run++; continue; }
      if (hit === mark + 1 && run >= 12 && mark >= 0) {
        if (hit === 3) return `a row of the pattern as raw ${bpp * 8}-bit ${order.toUpperCase()} pixels at byte ${i}`;
        mark = hit; run = 1; continue;
      }
      mark = hit === 0 ? 0 : -1; run = hit === 0 ? 1 : 0;
    }
  }
  return null;
}
function jpegsIn(bytes: Buffer): Buffer[] {
  const out: Buffer[] = [];
  for (let i = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff])); i >= 0 && out.length < 40; i = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]), i + 3)) {
    const end = bytes.indexOf(Buffer.from([0xff, 0xd9]), i + 3);
    if (end < 0) break;
    out.push(bytes.subarray(i, end + 2));
  }
  return out;
}
function filesUnder(root: string): string[] {
  if (!existsSync(root)) return [];
  if (statSync(root).isFile()) return [root];
  return readdirSync(root, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesUnder(join(root, d.name)) : d.isFile() ? [join(root, d.name)] : []));
}
const unlessThrown = (find: () => string | null): string | null => { try { return find(); } catch (err) { return err instanceof Error && err.message.startsWith('BLOCKED') ? blocked(err.message) : null; } };
export function patternInFile(file: string, scratch: string): string | null {
  const bytes = readFileSync(file);
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? unlessThrown(() => patternIn(decodePng(bytes))) : null;
  if (png) return png;
  for (const jpeg of jpegsIn(bytes)) {
    const hit = unlessThrown(() => patternIn(decodePng(pngOfJpeg(jpeg, scratch, `a JPEG inside ${redact(file)}`))));
    if (hit) return `${hit} in a JPEG inside it`;
  }
  if (bytes.subarray(4, 8).toString('latin1') === 'ftyp') {
    const hit = unlessThrown(() => framesOf(file, scratch, 30, `the frames of ${redact(file)}`).map((f) => patternIn(decodePng(readFileSync(f)))).find((h) => h !== null) ?? null);
    if (hit) return `${hit} in a frame of it`;
  }
  return patternInRaw(bytes);
}
export function scanFor(roots: Record<string, string>, scratch: string): string[] {
  const found: string[] = [];
  for (const [what, root] of Object.entries(roots)) for (const file of filesUnder(root)) {
    const hit = patternInFile(file, scratch);
    if (hit) found.push(`${what}: the file ${redact(file)} (${relative(root, file) || file.split('/').pop()}) holds ${hit}`);
  }
  return found;
}
