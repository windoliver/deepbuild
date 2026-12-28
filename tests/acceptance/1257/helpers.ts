import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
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
export const TIMEOUT = 3_600_000;
export const HOOK_TIMEOUT = 300_000;
const RUN_TIMEOUT = 1_800_000;

export const FLICKS = 705_600_000;
export const HZ = 60;
export const PERIOD = FLICKS / HZ;
export const MS = FLICKS / 1000;
export const atSeconds = (s: number): number => Math.round(s * FLICKS);
export const secondsOf = (t: number): number => t / FLICKS;

export const ID = {
  1: '#1257.172daaec',
  2: '#1257.155b74b2',
  3: '#1257.fd3e2779',
  4: '#1257.e2faca48',
  5: '#1257.839013b1',
  6: '#1257.45926f1b',
  7: '#1257.a74f6cad',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#1257.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== ID[n]) throw Error(`criterion ${n} as this file quotes it hashes to ${id}; the issue's criterion ${n} is ${ID[n]}`);
  return `AC${n} ${id}`;
}

export const blocked = (why: string): never => expect.fail(`BLOCKED: ${why}; this is not a pass`);
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export function requireMac(what: string): void {
  if (process.platform !== 'darwin') inconclusive(`${what} runs on macOS (the issue: Mac only for the screenshots and the web player run); this is ${process.platform}`);
}

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
export function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const show = (v: unknown, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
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

const BUILD_ARGS = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
export const BUILD_COMMAND = `cargo ${BUILD_ARGS.join(' ')}`;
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
    dir = mkdtempSync(join(tmpdir(), 'deep-1257-bins-'));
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
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1257-')); made.push(d); return d; };
}

export const SESSION = 'sess-1257';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-1257', name: 'Test agent: camera follow', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const CLOCK: JsonObject = { lead: 2 * MS, check: MS / 2 };
export const WINDOW: Size = [1512, 982];
const DISPLAY: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: HZ, next_vsync: PERIOD, color_space: 'p3' };
export const DOC = (n: number): string => `01JB1257D${String(n).padStart(17, '0')}`;
export const PANEL = 'p1';

export interface ScenarioOptions { reducedMotion?: boolean }
export function scenario(evidence: string, doc: string, size: Size, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: CLOCK, displays: [DISPLAY], window: WINDOW,
    panels: { [PANEL]: { rect: [0, 0, size[0], size[1]] } }, docs: { [doc]: { panel: PANEL } },
    ...(o.reducedMotion ? { reduced_motion: true } : {}), calls,
  };
}

function answer(bin: string, args: string[], sc: JsonObject, what: string): { status: number | null; line: JsonValue; stderr: string } {
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) expect.fail(`${what}: deep-show ${args.join(' ')} ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? `did not finish within ${RUN_TIMEOUT / 60_000} minutes` : `could not run: ${r.error.message}`}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = redact(String(line).slice(0, 800)); }
  return { status: r.status, line, stderr: redact((r.stderr ?? '').slice(-1500)) };
}
export const SURFACE = 'holds this suite\'s follow control, `state.following` and `camera_paths` call (README: The surface under test)';
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const a = answer(bin, ['run'], sc, what);
  expect(a.status, `${what}: deep-show run exits 0; stderr: ${a.stderr}`).toBe(0);
  const out = obj(a.line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario (ok: true), which ${SURFACE}; it answered ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}
export function runScreen(bin: string, sc: JsonObject, out: string, t: number, scale: number, what: string): Buffer {
  const a = answer(bin, ['screen'], { ...sc, out, t, scale }, what);
  if (isObject(a.line) && a.line['code'] === 'unsupported_platform') inconclusive(`${what}: the app's window draws on macOS; this is ${process.platform}`);
  const o = obj(a.line, `${what}: deep-show screen's answer (stderr ${a.stderr})`);
  expect(o['ok'], `${what}: deep-show screen draws the window: ${show(o)}`).toBe(true);
  expect(existsSync(out), `${what}: the window's PNG is written`).toBe(true);
  return readFileSync(out);
}

export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  private add(c: JsonObject, when: number): number {
    this.last = Math.max(this.last + 1, Math.round(when));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  get now(): number { return this.last; }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 706); }
  input(event: JsonObject, when: number): number { return this.add({ call: 'input', panel: PANEL, event }, when); }
  control(control: string, value: JsonValue, when: number): number { return this.input({ type: 'control', control, value }, when); }
  follow(distance: Distance | null, when: number, entity = 'truck'): number { return this.control(FOLLOW, distance === null ? null : { entity, distance }, when); }
  drag(from: V2, by: V2, when: number, span = atSeconds(0.25), steps = 5): { down: number; up: number } {
    const down = this.input({ type: 'down', pos: from, button: 'primary' }, when);
    for (let k = 1; k <= steps; k++) this.input({ type: 'move', pos: [from[0] + (by[0] * k) / steps, from[1] + (by[1] * k) / steps] }, when + (span * k) / (steps + 1));
    const up = this.input({ type: 'up', pos: [from[0] + by[0], from[1] + by[1]], button: 'primary' }, when + span);
    return { down, up };
  }
  scope(when: number): number { return this.add({ call: 'scope', panel: PANEL }, when); }
  presented(when: number): number { return this.add({ call: 'presented', panel: PANEL }, when); }
  paths(when: number): number { return this.add({ call: 'camera_paths', panel: PANEL }, when); }
  track(doc: string, when = this.last + 50 * MS): number { return this.add({ call: 'track', doc }, when); }
  dataHash(doc: string, t: number, when = this.last + 50 * MS): number { return this.add({ call: 'eval', doc, t, data_hash: true }, when); }
  exportFrames(doc: string, out: string, rate: [number, number], when = this.last + 50 * MS): number { return this.add({ call: 'export', doc, out, video: { codec: 'png_seq' }, frame_rate: rate }, when); }
  exportWeb(doc: string, out: string, when = this.last + 50 * MS): number { return this.add({ call: 'export', doc, out, video: { codec: 'web' } }, when); }
}

export function presented(reply: JsonObject | undefined, what: string): void {
  expect(reply?.['outcome'], `${what} is presented; the reply: ${show(reply?.['issues'] ?? reply, 2500)}`).toBe('presented');
  const errors = (Array.isArray(reply?.['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export type Distance = 'close' | 'mid' | 'wide';
export const FOLLOW = 'ride';
export interface Following { entity: string; distance: string }
export function followingOf(reply: JsonObject | undefined, what: string): Following | null {
  const state = obj(at(reply, 'state'), `${what}: state (${show(reply, 400)})`);
  expect('following' in state, `${what}: state.following is held, {entity, distance} or null; state is ${show(state, 600)}`).toBe(true);
  const f = state['following'];
  if (f === null) return null;
  const o = obj(f, `${what}: state.following`);
  return { entity: str(o['entity'], `${what}: state.following.entity`), distance: str(o['distance'], `${what}: state.following.distance`) };
}

export type V2 = [number, number];
export type V3 = [number, number, number];
export type Size = [number, number];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const fmt = (p: readonly number[]): string => `(${p.map((v) => v.toFixed(6)).join(', ')})`;
const rad = (deg: number): number => (deg * Math.PI) / 180;

export interface Pose { position: V3; target: V3; fov: number; azimuth: number | null; elevation: number | null; distance: number | null }
const v3Of = (v: JsonValue | undefined): V3 | null =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[] as V3) : null;
const numOr = (v: JsonValue | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function poseOf(v: JsonValue | undefined, what: string): Pose {
  const position = v3Of(at(v, 'position'));
  const target = v3Of(at(v, 'target'));
  const fov = at(v, 'fov');
  expect(position !== null && target !== null && typeof fov === 'number', `${what}: a camera {position, target, fov}, got ${show(v, 500)}`).toBe(true);
  return { position: position!, target: target!, fov: fov as number, azimuth: numOr(at(v, 'azimuth')), elevation: numOr(at(v, 'elevation')), distance: numOr(at(v, 'distance')) };
}

export interface Frame { vsync: number; t: number; pose: Pose }
export function framesOf(reply: JsonObject | undefined, what: string): Frame[] {
  return arr(at(reply, 'frames'), `${what}: frames (${show(reply, 500)})`).map((f, i) => ({
    vsync: num(at(f, 'vsync'), `${what}: frames[${i}].vsync`), t: num(at(f, 't'), `${what}: frames[${i}].t`), pose: poseOf(at(f, 'camera'), `${what}: frames[${i}].camera`),
  }));
}
export const frameName = (f: Frame): string => `frame ${Math.round(f.vsync / PERIOD)} (t = ${secondsOf(f.t).toFixed(4)} s)`;
export function framesBetween(frames: Frame[], from: number, to: number): Frame[] {
  return frames.filter((f) => f.t >= from && f.t <= to);
}
export function gaps(frames: Frame[], from: number, to: number, what: string): string[] {
  const want = new Set<number>();
  for (let k = Math.ceil(from / PERIOD); k * PERIOD <= to; k++) want.add(k);
  for (const f of frames) want.delete(Math.round(f.vsync / PERIOD));
  return want.size ? [`${what}: ${want.size} of the 60 Hz frames between ${secondsOf(from)} s and ${secondsOf(to)} s are not presented, the first vsync ${Math.min(...want)}`] : [];
}

export function focalOf(pose: Pose, size: Size): number { return Math.max(...size) / 2 / Math.tan(rad(pose.fov) / 2); }
function basis(pose: Pose): { f: V3; r: V3; u: V3 } {
  const f = unit(sub(pose.target, pose.position));
  const r = unit(cross(f, [0, 1, 0]));
  return { f, r, u: cross(r, f) };
}
export function project(pose: Pose, size: Size, p: V3): V2 | null {
  const { f, r, u } = basis(pose);
  const focal = focalOf(pose, size);
  const d = sub(p, pose.position);
  const z = dot(d, f);
  return z > 1e-9 ? [size[0] / 2 + (focal * dot(d, r)) / z, size[1] / 2 - (focal * dot(d, u)) / z] : null;
}
export const depthOf = (pose: Pose, p: V3): number => dot(sub(p, pose.position), basis(pose).f);

export interface Box { item: string; min: V3; max: V3 }
export function boxDistance(p: V3, b: Box): number {
  const d = [0, 1, 2].map((k) => Math.max(b.min[k]! - p[k]!, 0, p[k]! - b.max[k]!));
  return Math.hypot(d[0]!, d[1]!, d[2]!);
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body) >>> 0, body.length + 4);
  return out;
}
function chunksOf(png: Buffer, what: string): { type: string; data: Buffer }[] {
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${what} is a PNG`).toBe(true);
  const out: { type: string; data: Buffer }[] = [];
  for (let k = 8; k + 8 <= png.length;) {
    const size = png.readUInt32BE(k);
    out.push({ type: png.toString('latin1', k + 4, k + 8), data: png.subarray(k + 8, k + 8 + size) });
    k += size + 12;
  }
  return out;
}
export function pngSize(png: Buffer, what: string): Size {
  const header = chunksOf(png, what).find((c) => c.type === 'IHDR');
  expect(header, `${what} holds a header`).toBeDefined();
  return [header!.data.readUInt32BE(0), header!.data.readUInt32BE(4)];
}
export function recordingOf(frames: Buffer[], perSecond: number): Buffer {
  const parts = frames.map((f, i) => chunksOf(f, `frame ${i}`));
  const header = parts[0]!.find((c) => c.type === 'IHDR')!.data;
  parts.forEach((p, i) => expect(p.find((c) => c.type === 'IHDR')!.data.equals(header), `frame ${i} has the first frame's size and pixel format`).toBe(true));
  const u32 = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0, 0); return b; };
  const u16 = (n: number): Buffer => { const b = Buffer.alloc(2); b.writeUInt16BE(n, 0); return b; };
  let sequence = 0;
  const out: Buffer[] = [PNG_SIGNATURE, chunk('IHDR', header), chunk('acTL', Buffer.concat([u32(frames.length), u32(0)]))];
  parts.forEach((p, i) => {
    out.push(chunk('fcTL', Buffer.concat([u32(sequence++), header.subarray(0, 8), u32(0), u32(0), u16(1), u16(perSecond), Buffer.from([0, 0])])));
    for (const c of p.filter((x) => x.type === 'IDAT')) out.push(i === 0 ? chunk('IDAT', c.data) : chunk('fdAT', Buffer.concat([u32(sequence++), c.data])));
  });
  out.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(out);
}

const SERVER = `
const http = require('http'), fs = require('fs'), path = require('path');
const [root] = process.argv.slice(1);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
const s = http.createServer((q, r) => {
  const url = decodeURIComponent((q.url || '/').split('?')[0].split('#')[0]);
  const rel = url === '/' ? 'index.html' : url.replace(/^\\/+/, '');
  const file = path.resolve(root, rel);
  let body = null;
  if (file.startsWith(path.resolve(root) + path.sep)) { try { body = fs.readFileSync(file); } catch {} }
  if (!body) { r.statusCode = 404; r.end(); return; }
  let type = types[path.extname(file)] || 'application/octet-stream';
  if (body.length >= 4 && body[0] === 0 && body[1] === 0x61 && body[2] === 0x73 && body[3] === 0x6d) type = 'application/wasm';
  r.setHeader('content-type', type);
  r.setHeader('cache-control', rel === 'index.html' ? 'no-cache' : 'max-age=31536000');
  r.end(body);
});
s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;

export class Server {
  private child: ChildProcess | null = null;
  origin = '';
  async start(root: string): Promise<string> {
    const child = spawn(process.execPath, ['-e', SERVER, root], { stdio: ['ignore', 'pipe', 'inherit'] });
    this.child = child;
    const port = await new Promise<number>((done, fail) => { child.stdout!.once('data', (d: Buffer) => done(Number(String(d).trim()))); child.once('error', fail); });
    this.origin = `http://127.0.0.1:${port}`;
    return this.origin;
  }
  async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (child?.pid && child.exitCode === null) await new Promise<void>((done) => { child.once('exit', () => done()); child.kill(); });
  }
}

export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars',
];
const CDP_BOUND_MS = 300_000;

type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Message;
      if (m.id === undefined) return;
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {});
    });
    ws.addEventListener('close', () => { for (const p of this.pending.values()) p.fail(Error('the DevTools connection closed')); this.pending.clear(); });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Record<string, unknown> = {}, session = ''): Promise<Record<string, unknown>> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      this.pending.set(id, { done, fail });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  close(): void { this.ws.close(); }
}

export class Tab {
  constructor(private readonly cdp: Protocol, private readonly session: string) {}
  async evaluate<T>(expression: string): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, timeout: CDP_BOUND_MS }, this.session);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  async ready(): Promise<{ ready: boolean; player: boolean; gpu: string }> {
    return this.evaluate(`new Promise((done) => {
      const report = async (ready) => { const p = document.querySelector('deep-player');
        const gpu = !navigator.gpu ? 'no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'no adapter';
        done({ ready, player: !!p, gpu }); };
      const look = () => { const p = document.querySelector('deep-player');
        if (!p) { if (document.readyState === 'complete') report(false); else addEventListener('load', look, { once: true }); return; }
        if (p.ready === true) report(true); else p.addEventListener('ready', () => report(true), { once: true }); };
      look(); })`);
  }
  probe(): Promise<JsonValue> {
    return this.evaluate<JsonValue>(`(async () => JSON.parse(JSON.stringify((await document.querySelector('deep-player').probe()) ?? null)))()`);
  }
  async hasMembers(names: string[]): Promise<string[]> {
    return this.evaluate<string[]>(`(() => { const p = document.querySelector('deep-player'); return ${JSON.stringify(names)}.filter((n) => typeof p[n] !== 'function'); })()`);
  }
  async posesAt(entity: string, distance: string, startSeconds: number, seconds: number[]): Promise<JsonValue[]> {
    return this.evaluate<JsonValue[]>(`(async () => {
      const p = document.querySelector('deep-player'); const seen = [];
      const drawn = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      p.pause(); p.currentTime = ${startSeconds}; await drawn();
      await p.follow(${JSON.stringify(entity)}, ${JSON.stringify(distance)});
      for (const s of ${JSON.stringify(seconds)}) { p.currentTime = s; await drawn(); seen.push({ seconds: s, probe: JSON.parse(JSON.stringify((await p.probe()) ?? null)) }); }
      return seen; })()`);
  }
}

export class Chrome {
  private constructor(private readonly chrome: ChildProcess, private readonly cdp: Protocol, private readonly profile: string) {}
  static async open(): Promise<Chrome> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME}; the player is driven in headless Chrome with WebGPU. Unblock: install Google Chrome there or set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-1257-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const url = await new Promise<string>((done) => {
      let text = '';
      chrome.stderr!.on('data', (d: Buffer) => { text += String(d); const m = /DevTools listening on (ws:\/\/\S+)/.exec(text); if (m) done(m[1]!); });
      chrome.once('exit', () => done(''));
    });
    if (!url) { stop(chrome, profile); blocked(`${CHROME} opened no DevTools port (exit ${String(chrome.exitCode)}). Unblock: run where headless Chrome starts`); }
    let cdp: Protocol;
    try { cdp = await Protocol.connect(url); } catch (e) { stop(chrome, profile); return blocked((e as Error).message); }
    return new Chrome(chrome, cdp, profile);
  }
  async open(url: string, viewport: Size): Promise<Tab> {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    await this.cdp.send('Page.enable', {}, sessionId);
    await this.cdp.send('Runtime.enable', {}, sessionId);
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: viewport[0], height: viewport[1], deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.cdp.send('Page.navigate', { url }, sessionId);
    return new Tab(this.cdp, sessionId);
  }
  close(): void {
    this.cdp.close();
    stop(this.chrome, this.profile);
  }
}
function stop(chrome: ChildProcess, profile: string): void {
  if (chrome.pid && chrome.exitCode === null) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } }
  rmSync(profile, { recursive: true, force: true });
}

export interface Played { server: Server; chrome: Chrome; tab: Tab }
export async function play(folder: string, viewport: Size): Promise<Played> {
  const server = new Server();
  const origin = await server.start(folder);
  let chrome: Chrome;
  try { chrome = await Chrome.open(); } catch (e) { await server.stop(); throw e; }
  const tab = await chrome.open(`${origin}/index.html`, viewport);
  return { server, chrome, tab };
}
export function useBrowsers(): (p: Played) => Played {
  const open: Played[] = [];
  afterEach(async () => { for (const p of open.splice(0)) { p.chrome.close(); await p.server.stop(); } }, HOOK_TIMEOUT);
  return (p) => { open.push(p); return p; };
}
