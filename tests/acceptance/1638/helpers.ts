import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V2 = [number, number];
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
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
const MS = FLICKS / 1000;
export const atSeconds = (s: number): number => Math.round(s * FLICKS);
export const secondsOf = (t: number): number => t / FLICKS;

const ID = {
  1: '#1638.d3845089',
  2: '#1638.1da87a29',
  3: '#1638.2ec45e69',
  4: '#1638.6e7aefe9',
  5: '#1638.b8bfe338',
  6: '#1638.130f3530',
  7: '#1638.d0bf4dbc',
  8: '#1638.45d5e59f',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#1638.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== ID[n]) throw Error(`criterion ${n} as this file quotes it hashes to ${id}; the issue's criterion ${n} is ${ID[n]}`);
  return `AC${n} ${id}`;
}

const blocked = (why: string): never => expect.fail(`BLOCKED: ${why}; this is not a pass`);

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const show = (v: unknown, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const at = (v: JsonValue | undefined, ...keys: string[]): JsonValue | undefined => {
  let cur: JsonValue | undefined = v;
  for (const k of keys) cur = isObject(cur) ? cur[k] : undefined;
  return cur;
};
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

const BUILD_ARGS = ['build', '--locked', '--bin', 'deep-show'];
const BUILD_COMMAND = `cargo ${BUILD_ARGS.join(' ')}`;
function build(to: string): string {
  const r = spawnSync('cargo', BUILD_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return redact(`${BUILD_COMMAND} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|^warning/.test(l)).join('\n').slice(-4000)}`);
  copyFileSync(join(TARGET, 'debug', 'deep-show'), to);
  return '';
}
export function useShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1638-bins-'));
    error = build(join(dir, 'deep-show'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `deep-show builds: ${BUILD_COMMAND}`).toBe('');
    return join(dir, 'deep-show');
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); }, HOOK_TIMEOUT);
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1638-')); made.push(d); return d; };
}

const SESSION = 'sess-1638';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-1638', name: 'Test agent: the camera you move', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const CLOCK: JsonObject = { lead: 2 * MS, check: MS / 2 };
const WINDOW: V2 = [1512, 982];
export const VIEW: V2 = [480, 240];
const P1: [number, number, number, number] = [0, 0, VIEW[0], VIEW[1]];
export const P2: [number, number, number, number] = [VIEW[0], 0, 320, 240];
export const CENTRE: V2 = [VIEW[0] / 2, VIEW[1] / 2];
export const DOC = (n: number): string => `01JB1638D${String(n).padStart(17, '0')}`;

interface ScenarioOptions { hz?: number; reducedMotion?: boolean; second?: string }
export function scenario(evidence: string, doc: string, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  const hz = o.hz ?? 60;
  const display: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: hz, next_vsync: FLICKS / hz, color_space: 'p3' };
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: CLOCK, displays: [display], window: WINDOW,
    panels: { p1: { rect: [...P1] }, ...(o.second ? { p2: { rect: [...P2] } } : {}) }, docs: { [doc]: { panel: 'p1' }, ...(o.second ? { [o.second]: { panel: 'p2' } } : {}) },
    ...(o.reducedMotion ? { reduced_motion: true } : {}), calls,
  };
}

function answer(bin: string, sc: JsonObject, what: string): { status: number | null; line: JsonValue; stderr: string } {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) expect.fail(`${what}: deep-show run ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? `did not finish within ${RUN_TIMEOUT / 60_000} minutes` : `could not run: ${r.error.message}`}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = redact(String(line).slice(0, 800)); }
  return { status: r.status, line, stderr: redact((r.stderr ?? '').slice(-1500)) };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const a = answer(bin, sc, what);
  expect(a.status, `${what}: deep-show run exits 0; stderr: ${a.stderr}`).toBe(0);
  const out = obj(a.line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true); it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

const KEYS: Record<string, string> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e', Escape: 'Escape', Tab: 'Tab', Enter: 'Enter' };
export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  private add(c: JsonObject, when: number): number {
    this.last = Math.max(this.last + 1, Math.round(when));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  get now(): number { return this.last; }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, MS); }
  input(event: JsonObject, when: number, panel = 'p1'): number { return this.add({ call: 'input', panel, event }, when); }
  down(pos: V2, when: number, o: { button?: 'primary' | 'secondary'; mods?: string[]; panel?: string } = {}): number {
    return this.input({ type: 'down', pos: [...pos], button: o.button ?? 'primary', ...(o.mods ? { mods: o.mods } : {}) }, when, o.panel);
  }
  move(pos: V2, when: number, panel = 'p1'): number { return this.input({ type: 'move', pos: [...pos] }, when, panel); }
  up(pos: V2, when: number, o: { button?: 'primary' | 'secondary'; mods?: string[]; panel?: string } = {}): number {
    return this.input({ type: 'up', pos: [...pos], button: o.button ?? 'primary', ...(o.mods ? { mods: o.mods } : {}) }, when, o.panel);
  }
  click(pos: V2, when: number, panel = 'p1'): number {
    const i = this.down(pos, when, { panel });
    this.up(pos, when + 1, { panel });
    return i;
  }
  drag(from: V2, by: V2, when: number, o: { button?: 'primary' | 'secondary'; mods?: string[]; steps?: number; span?: number } = {}): { down: number; up: number } {
    const steps = o.steps ?? 4;
    const span = o.span ?? atSeconds(0.1);
    const down = this.down(from, when, o);
    for (let k = 1; k <= steps; k++) this.move([from[0] + (by[0] * k) / steps, from[1] + (by[1] * k) / steps], when + (span * k) / (steps + 1));
    const up = this.up([from[0] + by[0], from[1] + by[1]], when + span, o);
    return { down, up };
  }
  key(code: string, when: number, phase: 'down' | 'up' = 'down', panel = 'p1'): number {
    return this.input({ type: 'key', code, key: KEYS[code] ?? code, phase }, when, panel);
  }
  hold(code: string, from: number, to: number, panel = 'p1'): number {
    this.key(code, from, 'down', panel);
    return this.key(code, to, 'up', panel);
  }
  motion(delta: V2, when: number): number { return this.input({ type: 'motion', delta: [...delta] }, when); }
  scope(when: number, panel = 'p1'): number { return this.add({ call: 'scope', panel }, when); }
  presented(when: number): number { return this.add({ call: 'presented', panel: 'p1' }, when); }
  paths(when: number): number { return this.add({ call: 'camera_paths', panel: 'p1' }, when); }
  lock(when: number): number { return this.add({ call: 'pointer_lock' }, when); }
  see(when: number): number { return this.add({ call: 'see', panel: 'p1' }, when); }
  view(when: number): number { return this.add({ call: 'view', panel: 'p1' }, when); }
  track(doc: string, when: number): number { return this.add({ call: 'track', doc }, when); }
  golden(doc: string, t: number, when: number): number { return this.add({ call: 'eval', doc, t, pixels: true }, when); }
  renderBack(doc: string, t: number, when: number): number { return this.add({ call: 'render_back', session: SESSION, doc, rev: 1, t, size: [...VIEW] }, when); }
  exportFrames(doc: string, out: string, when: number): number { return this.add({ call: 'export', doc, out, video: { codec: 'png_seq' }, frame_rate: [2, 1] }, when); }
  ask(when: number): number { return this.add({ call: 'ask', panel: 'p1', session: SESSION, words: 'What are these parts made of?' }, when); }
}

export function presented(reply: JsonObject | undefined, what: string): void {
  expect(reply?.['outcome'], `${what} is presented; the reply: ${show(reply?.['issues'] ?? reply, 2500)}`).toBe('presented');
  const errors = (Array.isArray(reply?.['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / length(a));
export const dist = (a: V3, b: V3): number => length(sub(a, b));
export const fmt = (p: readonly number[], digits = 6): string => `(${p.map((v) => v.toFixed(digits)).join(', ')})`;
const rad = (deg: number): number => (deg * Math.PI) / 180;
export const deg = (r: number): number => (r * 180) / Math.PI;
export const turnBetween = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;

export interface Pose { position: V3; target: V3; azimuth: number; elevation: number; up: V3 | null; raw: JsonObject }
const v3 = (v: JsonValue | undefined): V3 | null =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[] as V3) : null;
function poseOf(camera: JsonValue | undefined, what: string): Pose {
  const c = obj(camera, `${what}: the camera`);
  const position = v3(c['position']);
  const target = v3(c['target']);
  expect(position !== null && target !== null, `${what}: a camera with a position and a target, got ${show(c, 500)}`).toBe(true);
  return { position: position!, target: target!, azimuth: num(c['azimuth'], `${what}: camera.azimuth`), elevation: num(c['elevation'], `${what}: camera.elevation`), up: v3(c['up']), raw: c };
}
export const stateOf = (reply: JsonObject | undefined, what: string): JsonObject => obj(at(reply, 'state'), `${what}: state (${show(reply, 500)})`);
export const cameraOf = (reply: JsonObject | undefined, what: string): Pose => poseOf(stateOf(reply, what)['camera'], what);
export function upOf(p: Pose, what: string): V3 {
  expect(p.up, `${what}: state.camera.up, the camera's own up in f64 (README: The surface under test), got ${show(p.raw, 400)}`).not.toBeNull();
  return p.up!;
}
export const poseText = (p: Pose): string => `position ${fmt(p.position, 9)}, target ${fmt(p.target, 9)}, azimuth ${p.azimuth}, elevation ${p.elevation}${p.up ? `, up ${fmt(p.up, 9)}` : ''}`;

export interface Frame { vsync: number; t: number; pose: Pose }
export function framesOf(reply: JsonObject | undefined, what: string): Frame[] {
  return arr(at(reply, 'frames'), `${what}: frames (${show(reply, 500)})`).map((f, i) => ({
    vsync: num(at(f, 'vsync'), `${what}: frames[${i}].vsync`), t: num(at(f, 't'), `${what}: frames[${i}].t`), pose: poseOf(at(f, 'camera'), `${what}: frames[${i}]`),
  }));
}
interface Clearance { vsync: number; t: number; item: string; value: number }
export function clearancesOf(reply: JsonObject | undefined, what: string): Clearance[] {
  return arr(at(reply, 'paths'), `${what}: paths (${show(reply, 500)})`).map((x, i) => obj(x, `${what}: paths[${i}]`)).filter((o) => o['measure'] === 'clearance').map((o, i) => ({
    vsync: num(o['vsync'], `${what}: paths[${i}].vsync`), t: num(o['t'], `${what}: paths[${i}].t`), item: str(o['item'], `${what}: paths[${i}].item`), value: num(o['value'], `${what}: paths[${i}].value`),
  }));
}

interface LockState { held: boolean; transcript: { t: number; event: string; cause: string }[] }
export function lockOf(reply: JsonObject | undefined, what: string): LockState {
  const r = obj(reply, what);
  expect('held' in r, `${what}: pointer_lock answers {held, transcript}, got ${show(r, 600)}`).toBe(true);
  return {
    held: isObject(r['held']),
    transcript: arr(r['transcript'], `${what}: transcript`).map((x, i) => { const o = obj(x, `${what}: transcript[${i}]`); return { t: num(o['t'], `${what}: transcript[${i}].t`), event: String(o['event'] ?? ''), cause: String(o['cause'] ?? '') }; }),
  };
}

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function project(p: Pose, fov: number, size: V2, point: V3): V2 | null {
  const f = unit(sub(p.target, p.position));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const focal = Math.max(...size) / 2 / Math.tan(rad(fov) / 2);
  const d = sub(point, p.position);
  const z = dot(d, f);
  return z > 1e-9 ? [size[0] / 2 + (focal * dot(d, r)) / z, size[1] / 2 - (focal * dot(d, u)) / z] : null;
}

export interface Image { width: number; height: number; rgba: Uint8Array }
export function decodePng(png: Buffer, what: string): Image {
  expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  const data: Buffer[] = [];
  for (let k = 8; k + 8 <= png.length;) {
    const size = png.readUInt32BE(k);
    const type = png.toString('latin1', k + 4, k + 8);
    const body = png.subarray(k + 8, k + 8 + size);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; }
    if (type === 'IDAT') data.push(body);
    k += size + 12;
  }
  expect(depth === 8 && (color === 6 || color === 2), `${what} is 8-bit RGB or RGBA (depth ${depth}, color type ${color})`).toBe(true);
  const channels = color === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= channels ? cur[x - channels]! : 0;
      const b = prev[x]!;
      const c = x >= channels ? prev[x - channels]! : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      cur[x] = (v + [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 4; k++) out[(y * width + x) * 4 + k] = k < channels ? cur[x * channels + k]! : 255;
    prev.set(cur);
  }
  return { width, height, rgba: out };
}
export const stored = (evidence: string, sha: string): Buffer => readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)));
