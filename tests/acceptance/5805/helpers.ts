import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect, type TestContext } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Box = [number, number, number, number];
export type Size = [number, number];
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const NODE = process.execPath;
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;

const ID = {
  1: '#5805.ff7c7d4b',
  2: '#5805.3854ca65',
  3: '#5805.851cdb71',
  4: '#5805.4be00ede',
  5: '#5805.37162eed',
} as const;
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#5805.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== ID[n]) throw Error(`criterion ${n} as this file quotes it hashes to ${id}; the issue's criterion ${n} is ${ID[n]}`);
  return `AC${n} ${id}`;
}

export const FLICKS = 705_600_000;
export const atSeconds = (s: number): number => Math.round(s * FLICKS);
export const docId = (n: number): string => `01JB5805D${String(n).padStart(17, '0')}`;

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const quietly = (step: () => void): void => { try { step(); } catch { return; } };

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
export function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const short = (value: JsonValue | undefined, n = 600): string => redact(JSON.stringify(value)?.slice(0, n) ?? 'undefined');

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const at = (v: JsonValue | undefined, ...keys: string[]): JsonValue | undefined => {
  let cur: JsonValue | undefined = v;
  for (const k of keys) cur = isObject(cur) ? cur[k] : undefined;
  return cur;
};
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${short(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${short(value)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${short(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value === 'string' && value !== '', `${what} is text, got ${short(value)}`).toBe(true);
  return value as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export const blocked = (why: string): Error => Error(`BLOCKED: ${why}`);

export const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const turnBetween = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;
export const fmt = (p: readonly number[], digits = 6): string => `(${p.map((v) => v.toFixed(digits)).join(', ')})`;

export interface Camera { position: V3; target: V3; azimuth: number; elevation: number }
const v3 = (v: JsonValue | undefined, what: string): V3 => {
  const a = arr(v, what);
  expect(a.length === 3 && a.every((x) => typeof x === 'number' && Number.isFinite(x)), `${what} is [x, y, z], got ${short(v)}`).toBe(true);
  return a as number[] as V3;
};
export function cameraFrom(value: JsonValue | undefined, what: string): Camera {
  const c = obj(value, what);
  return { position: v3(c['position'], `${what}.position`), target: v3(c['target'], `${what}.target`), azimuth: num(c['azimuth'], `${what}.azimuth`), elevation: num(c['elevation'], `${what}.elevation`) };
}
export const cameraIn = (reply: JsonObject, what: string): Camera => cameraFrom(obj(reply['state'], `${what}: state`)['camera'], `${what}: state.camera`);
export const cameraText = (c: Camera): string => `azimuth ${c.azimuth}°, elevation ${c.elevation}°, position ${fmt(c.position)}, target ${fmt(c.target)}`;
export function sameCamera(drawn: Camera, read: Camera): string[] {
  const off: string[] = [];
  if (!(Math.abs(turnBetween(read.azimuth, drawn.azimuth)) <= 1e-6)) off.push(`azimuth ${drawn.azimuth}° against ${read.azimuth}°`);
  if (!(Math.abs(drawn.elevation - read.elevation) <= 1e-6)) off.push(`elevation ${drawn.elevation}° against ${read.elevation}°`);
  if (!(dist(drawn.position, read.position) <= 1e-6)) off.push(`position ${fmt(drawn.position)} against ${fmt(read.position)}`);
  if (!(dist(drawn.target, read.target) <= 1e-6)) off.push(`target ${fmt(drawn.target)} against ${fmt(read.target)}`);
  return off;
}

export interface Marker { axis: string; pos: Size }
export function markersIn(reply: JsonObject, what: string): Marker[] {
  const axes = obj(obj(reply['state'], `${what}: state`)['axes'], `${what}: state.axes`);
  return arr(axes['markers'], `${what}: state.axes.markers`).map((m, k) => {
    const o = obj(m, `${what}: state.axes.markers[${k}]`);
    const pos = arr(o['pos'], `${what}: state.axes.markers[${k}].pos`);
    return { axis: str(o['axis'], `${what}: state.axes.markers[${k}].axis`), pos: [num(pos[0], `${what}: markers[${k}].pos[0]`), num(pos[1], `${what}: markers[${k}].pos[1]`)] };
  });
}
export const AXES = ['+x', '-x', '+y', '-y', '+z', '-z'];

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer, what: string): Image {
  expect(file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  let at = 8;
  let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  expect(depth === 8 && (color === 2 || color === 6) && interlace === 0, `${what} is an 8-bit RGB or RGBA PNG, not interlaced (depth ${depth}, color type ${color}, interlace ${interlace})`).toBe(true);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = previous[i]!;
      const c = i >= channels ? previous[i - channels]! : 0;
      line[i] = (line[i]! + [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter]!) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 4; k++) rgba[(y * width + x) * 4 + k] = k < channels ? line[x * channels + k]! : 255;
    previous = line;
  }
  return { width, height, rgba };
}
const pixel = (img: Image, x: number, y: number): number[] => {
  const i = (Math.min(img.height - 1, Math.max(0, Math.round(y))) * img.width + Math.min(img.width - 1, Math.max(0, Math.round(x)))) * 4;
  return [img.rgba[i]!, img.rgba[i + 1]!, img.rgba[i + 2]!];
};
const MARKER_REACH = 6;
const MARKER_LEVELS = 40;
export function markersMissing(img: Image, k: number, markers: readonly Marker[], sky: Size, what: string): string[] {
  const ground = pixel(img, sky[0] * k, sky[1] * k);
  const missing: string[] = [];
  for (const m of markers) {
    let most = 0;
    for (let dy = -MARKER_REACH; dy <= MARKER_REACH; dy += 2) for (let dx = -MARKER_REACH; dx <= MARKER_REACH; dx += 2) {
      const p = pixel(img, (m.pos[0] + dx) * k, (m.pos[1] + dy) * k);
      most = Math.max(most, ...p.map((c, i) => Math.abs(c - ground[i]!)));
    }
    if (!(most > MARKER_LEVELS)) missing.push(`${what} draws no marker at ${m.axis} ${fmt(m.pos, 1)}: within ${MARKER_REACH} px of it every pixel is within ${most} levels of the sky's (${ground.join(', ')}) at ${fmt(sky, 0)}`);
  }
  return missing;
}

const made: string[] = [];
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh5805-'));
  made.push(dir);
  return dir;
}
async function stopOwnedAndRemoveFolders(): Promise<void> {
  for (const pid of owned) quietly(() => process.kill(pid, 'SIGTERM'));
  const deadline = Date.now() + 15_000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) quietly(() => process.kill(pid, 'SIGKILL'));
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
export function cleanUpAfterTheFile(): void {
  afterAll(stopOwnedAndRemoveFolders, 120_000);
}

const targetDir = (): string => resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const buildEnv = (): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync('/opt/homebrew/opt/rustup/bin') ? { PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}` } : {}),
});
function cargo(args: string[]): string {
  const r = spawnSync('cargo', args, { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status === 0) return '';
  const told = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading|Finished|^warning/.test(l)).join('\n');
  return redact(`cargo ${args.join(' ')} failed:\n${told.slice(-4000)}`);
}
const APP_BUILD = ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'canvas-fixture'];
const SHOW_BUILD = ['build', '--locked', '--bin', 'deep-show'];
const HOOK_BUILD = ['build', '--locked', '-p', 'deep-hook', '--bin', 'deep-hook'];

function useBinary(args: string[], from: string, name: string, onlyOnMacos: boolean): () => string {
  let dir = '';
  let error = 'not built here';
  beforeAll(() => {
    if (onlyOnMacos && process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-5805-bin-'));
    error = cargo(args);
    if (error === '') copyFileSync(join(targetDir(), from, name), join(dir, name));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    if (/cargo could not run/.test(error)) expect.fail(`BLOCKED: ${error}: this machine lacks the Rust toolchain`);
    expect(error, `it builds: cargo ${args.join(' ')}`).toBe('');
    return join(dir, name);
  };
}
export const useApp = (): (() => string) => useBinary(APP_BUILD, 'release', 'deep-app', true);
export const useShow = (): (() => string) => useBinary(SHOW_BUILD, 'debug', 'deep-show', false);

const NOT_MACOS = `BLOCKED: the app's window and its GPU-layer views draw on macOS's Metal device; this is ${process.platform}`;
let machineJudged: Promise<string> | undefined;
async function whyFramesAreNotJudgedHere(): Promise<string> {
  if (process.platform !== 'darwin') return NOT_MACOS;
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { fingerprint(): { model: string | null; chip: string | null; memoryBytes: number | null }; references: { name: string; model: string | null; chip: string | null; memoryBytes: number | null }[] };
  const here = bench.fingerprint();
  const known = bench.references.some((r) => r.model === here.model && r.chip === here.chip && r.memoryBytes === here.memoryBytes);
  return known ? '' : `INCONCLUSIVE: the issue runs on the reference Mac (${bench.references.map((r) => r.name).join(' or ')}); this is ${here.model ?? 'an unknown model'} (${here.chip ?? 'unknown chip'})`;
}
export async function onAReferenceMac(ctx: TestContext): Promise<void> {
  const why = await (machineJudged ??= whyFramesAreNotJudgedHere());
  if (why !== '') ctx.skip(why);
}

const GPU_LEASE = join(homedir(), '.cache', 'deepbuild-gpu', 'lease');
const GPU_LEASE_WAIT_MS = 600_000;
function gpuLeaseHolder(): number {
  try { return Number(readFileSync(GPU_LEASE, 'utf8').trim()); } catch { return NaN; }
}
function whyTheGpuLeaseIsNotTaken(): string {
  try { mkdirSync(dirname(GPU_LEASE), { recursive: true }); } catch (error) { return `its folder can't be made: ${(error as Error).message}`; }
  for (let tries = 0; tries < 3; tries++) {
    try {
      const fd = openSync(GPU_LEASE, 'wx');
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return '';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return `the file can't be made: ${(error as Error).message}`;
      const by = gpuLeaseHolder();
      if (by === process.pid) return '';
      if (Number.isInteger(by) && by > 0 && alive(by)) return `process ${by} holds it`;
      quietly(() => unlinkSync(GPU_LEASE));
    }
  }
  return 'it could not be taken';
}
export async function underTheGpuLease<T>(ctx: TestContext, draws: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + GPU_LEASE_WAIT_MS;
  let why = whyTheGpuLeaseIsNotTaken();
  while (why !== '' && Date.now() < deadline) {
    await sleep(2000);
    why = whyTheGpuLeaseIsNotTaken();
  }
  if (why !== '') ctx.skip(`BLOCKED: a frame is drawn under the machine's GPU lease (~/.cache/deepbuild-gpu/lease), and after ${GPU_LEASE_WAIT_MS / 60_000} minutes ${why}; nothing was drawn`);
  try {
    return await draws();
  } finally {
    if (gpuLeaseHolder() === process.pid) quietly(() => unlinkSync(GPU_LEASE));
  }
}

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('TMUX') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('GIT_') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
function appEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_') && !key.startsWith('GIT_')) env[key] = value;
  return { ...env, HOME: home };
}

interface Ran { code: number | null; stdout: string; stderr: string; timedOut: boolean }
function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv, timeoutMs: number): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-4000)));
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); done({ code: null, stdout, stderr: `${stderr}\n${error.message}`, timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); done({ code, stdout, stderr, timedOut }); });
  });
}

export interface Hub { pid: number; home: string; socket: string; evidence: string; output(): string }
const HUB_PARTS = ['deep-show', 'deep-hook'];
let hubPartsBuilt: string | undefined;
function requireTheHubsParts(): void {
  hubPartsBuilt ??= [SHOW_BUILD, HOOK_BUILD].map(cargo).find((error) => error !== '') ?? '';
  if (hubPartsBuilt !== '') throw blocked(`what the hub runs didn't build: ${hubPartsBuilt}`);
  const missing = HUB_PARTS.filter((part) => !existsSync(join(REPO, 'target', 'debug', part)));
  if (missing.length > 0) throw blocked(`the hub looks for ${HUB_PARTS.join(' and ')} under <checkout>/target/debug (packages/hub/src/canvas.ts, paths.ts), where ${missing.join(' and ')} is missing; cargo built under ${redact(targetDir())}`);
  if (!existsSync(CLI)) throw blocked('the built CLI isn\'t at <checkout>/packages/cli/dist/main.js; run npm run build --workspaces first');
}

export const PANEL = 'main';
export async function hubShowing(doc: string, rect: Box): Promise<Hub> {
  requireTheHubsParts();
  const tmp = tempDir();
  const home = join(tmp, 'h');
  mkdirSync(home);
  const world = join(tmp, 'world.json');
  writeFileSync(world, `${JSON.stringify({ panels: { [PANEL]: { rect } }, docs: { [doc]: { panel: PANEL } } })}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_SHOW: world }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => (out = (out + d).slice(-8000)));
  const ready = await new Promise<boolean>((done) => {
    let first = '';
    const timer = setTimeout(() => done(false), 120_000);
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      out = (out + d).slice(-8000);
      if (first.includes('\n')) return;
      first += d;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      try { done((JSON.parse(first.split('\n')[0]!) as JsonObject)['ready'] === true); } catch { done(false); }
    });
    child.on('error', () => { clearTimeout(timer); done(false); });
    child.on('exit', () => { clearTimeout(timer); done(false); });
  });
  if (!ready || !child.pid) throw blocked(`the hub didn't start: ${redact(out.slice(0, 2000))}`);
  const root = join(home, '.deepbuild');
  return { pid: child.pid, home, socket: join(root, 'hub.sock'), evidence: join(root, 'evidence'), output: () => redact(out) };
}

export async function stopHub(hub: Hub): Promise<void> {
  try { process.kill(hub.pid, 'SIGTERM'); } catch { owned.delete(hub.pid); return; }
  const deadline = Date.now() + 15_000;
  while (alive(hub.pid) && Date.now() < deadline) await sleep(20);
  if (alive(hub.pid)) quietly(() => process.kill(hub.pid, 'SIGKILL'));
  owned.delete(hub.pid);
}

let calls = 0;
export function asTheApp(hub: Hub, method: string, params: JsonObject): Promise<JsonObject> {
  const token = readFileSync(join(hub.home, '.deepbuild', 'app', 'hub.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = connect(hub.socket);
    const id = `t5805#${++calls}`;
    let buffer = '';
    const end = (error: Error | undefined, value?: JsonObject): void => {
      clearTimeout(timer);
      sock.destroy();
      if (error) fail(error);
      else done(value ?? {});
    };
    const timer = setTimeout(() => end(blocked(`the hub gave no reply to ${method} as the app within 300 s`)), 300_000);
    sock.setEncoding('utf8');
    sock.on('error', (error) => end(blocked(`the hub's socket: ${error.message}`)));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line: JsonObject;
        try { line = JSON.parse(buffer.slice(0, i)) as JsonObject; } catch { line = {}; }
        buffer = buffer.slice(i + 1);
        if (line['hello'] === 'deep-hub') sock.write(`${JSON.stringify({ v: 1, hello: 'app', token })}\n`);
        else if (line['role'] === 'app') sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
        else if (line['id'] === id && isObject(line['result'])) return end(undefined, line['result']);
        else if (line['id'] === id || 'error' in line) return end(blocked(`the hub refused ${method} as the app: ${short(line)}`));
      }
    });
  });
}
export const onTheCanvas = (hub: Hub, call: JsonObject): Promise<JsonObject> => asTheApp(hub, 'canvas.user', { call });
export const scopeOf = (hub: Hub): Promise<JsonObject> => onTheCanvas(hub, { call: 'scope', panel: PANEL });

export interface Presentation { presented: JsonObject; layer: string }
export async function shownToTheApp(hub: Hub, doc: string, document: JsonObject): Promise<Presentation> {
  const file = join(hub.home, `${doc}.json`);
  writeFileSync(file, JSON.stringify(document));
  const ran = await run(NODE, [CLI, 'show', '--doc', doc, '--document', file, '--json'], childEnv(hub.home), 900_000);
  const last = ran.stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
  let reply: JsonObject | undefined;
  try { reply = last === undefined ? undefined : (JSON.parse(last) as JsonObject); } catch { reply = undefined; }
  if (reply === undefined) throw blocked(`deep show printed no JSON reply (exit ${ran.code}; ${redact(ran.stderr.slice(0, 800))}); the hub said: ${hub.output().slice(-800)}`);
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(reply['outcome'], `deep show of the fixture says presented; it answered ${short(reply, 1500)}`).toBe('presented');
  expect(errors, 'deep show of the fixture names no error').toEqual([]);
  const drawn = (await asTheApp(hub, 'canvas.drawn', {}))['presented'];
  const ours = (Array.isArray(drawn) ? drawn : []).filter((p): p is JsonObject => isObject(p) && String(p['doc']).toLowerCase() === doc.toLowerCase());
  const presented = obj(ours.at(-1), `the hub presents the document to the app (canvas.drawn): ${short(drawn, 1200)}`);
  const own = arr(presented['layers'], 'the presented layers').filter((l): l is JsonObject => isObject(l) && String(l['doc']).toLowerCase() === doc.toLowerCase());
  expect(own.length, `one presented layer is the document's own 3D layer: ${short(presented['layers'], 1200)}`).toBe(1);
  return { presented, layer: str(own[0]!['layer'], 'the 3D layer\'s ID') };
}

export interface Slot { layer: string; camera: Camera | null }
export interface Frame { frame: number; atMs: number; slots: Slot[]; capture: string | null }
export interface Sent { atMs: number; call: JsonObject; reply: JsonObject }
export interface Report { scale: number; frames: Frame[]; sent: Sent[] | null; raw: JsonObject }
function parseReport(line: string, what: string): Report {
  const raw = obj(JSON.parse(line) as JsonValue, `${what}: its report line`);
  const frames = arr(raw['frames'], `${what}: frames`).map((f, k) => {
    const x = obj(f, `${what}: frames[${k}]`);
    const slots = (Array.isArray(x['slots']) ? x['slots'] : []).filter(isObject).map((s) => ({ layer: String(s['layer']), camera: s['camera'] === undefined ? null : cameraFrom(s['camera'], `${what}: frames[${k}].slots[].camera`) }));
    return { frame: k, atMs: num(x['at_ms'], `${what}: frames[${k}].at_ms`), slots, capture: typeof x['capture'] === 'string' ? x['capture'] : null };
  });
  const sent = raw['calls'] === undefined ? null : arr(raw['calls'], `${what}: calls`).map((c, k) => {
    const o = obj(c, `${what}: calls[${k}]`);
    return { atMs: num(o['at_ms'], `${what}: calls[${k}].at_ms`), call: obj(o['call'], `${what}: calls[${k}].call`), reply: obj(o['reply'], `${what}: calls[${k}].reply`) };
  });
  return { scale: num(raw['scale'], `${what}: scale`), frames, sent, raw };
}

export type Input =
  | { type: 'down' | 'up'; pos: Size; button: 'primary' | 'secondary' }
  | { type: 'move'; pos: Size }
  | { type: 'key'; code: string; key: string; phase: 'down' | 'up' }
  | { type: 'motion'; delta: Size };
export interface Timed { atMs: number; input: Input }

async function runTheApp(bin: string, home: string, scenario: JsonObject, timeoutMs: number): Promise<{ line: string } | { how: string }> {
  const file = join(home, `scenario-${++calls}.json`);
  writeFileSync(file, JSON.stringify(scenario));
  const ran = await run(bin, ['--canvas', file], appEnv(home), timeoutMs);
  const line = ran.stdout.split('\n').reverse().find((l) => l.startsWith('{'));
  if (ran.code === 0 && line !== undefined) return { line };
  return { how: redact(`${ran.timedOut ? `it printed no report within ${Math.round(timeoutMs / 1000)} s` : `it exited ${ran.code}`}: ${ran.stderr.slice(-1500)}`) };
}
async function whyTheWindowDrawsNothing(bin: string): Promise<string> {
  const home = mkdtempSync(join(tmpdir(), 'deep-5805-probe-'));
  try {
    mkdirSync(join(home, 'evidence'));
    const ran = await runTheApp(bin, home, { evidence: join(home, 'evidence'), window: [480, 360], decode_ms: 0, run_ms: 300, revisions: [] }, 90_000);
    if ('how' in ran) return `the app's window drew no frame with nothing to show (no display, a locked screen, a hidden window or no Metal device): ${ran.how}`;
    const report = JSON.parse(ran.line) as JsonObject;
    return Array.isArray(report['frames']) && report['frames'].length > 0 ? '' : 'the app\'s window reported no frame with nothing to show';
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
let windowJudged: Promise<string> | undefined;
export async function onAScreenThatDraws(ctx: TestContext, bin: string): Promise<void> {
  const why = await (windowJudged ??= whyTheWindowDrawsNothing(bin));
  if (why !== '') ctx.skip(`INCONCLUSIVE: ${why}`);
}

export interface Showing { hub: Hub; window: Size; runMs: number; shown: Presentation; inputs: readonly Timed[]; captureMs?: readonly number[] }
export async function appDriven(ctx: TestContext, bin: string, o: Showing): Promise<Report> {
  const out = join(o.hub.home, `captures-${calls + 1}`);
  mkdirSync(out, { recursive: true });
  const scenario: JsonObject = {
    evidence: o.hub.evidence, window: [...o.window], decode_ms: 0, run_ms: o.runMs, follow: true,
    revisions: [{ at_ms: 0, presented: o.shown.presented }],
    inputs: o.inputs.map((i) => ({ at_ms: i.atMs, event: i.input as unknown as JsonObject })),
    ...(o.captureMs ? { capture_ms: [...o.captureMs], out } : {}),
  };
  const ran = await runTheApp(bin, o.hub.home, scenario, o.runMs + 240_000);
  if ('how' in ran) {
    windowJudged = whyTheWindowDrawsNothing(bin);
    const now = await windowJudged;
    if (now !== '') ctx.skip(`INCONCLUSIVE: deep-app --canvas ended without a report and the window no longer draws: ${now}`);
    return expect.fail(`deep-app --canvas ended without a report on a machine whose window draws: ${ran.how}`);
  }
  const report = parseReport(ran.line, 'deep-app --canvas');
  if (report.frames.length === 0) ctx.skip('INCONCLUSIVE: deep-app --canvas reported no frame');
  return report;
}

export const press = (atMs: number, pos: Size, button: 'primary' | 'secondary' = 'primary'): Timed => ({ atMs, input: { type: 'down', pos, button } });
export const release = (atMs: number, pos: Size, button: 'primary' | 'secondary' = 'primary'): Timed => ({ atMs, input: { type: 'up', pos, button } });
export const moveTo = (atMs: number, pos: Size): Timed => ({ atMs, input: { type: 'move', pos } });
const KEYS: Record<string, string> = { KeyW: 'w', Escape: 'Escape' };
export const keyOf = (atMs: number, code: string, phase: 'down' | 'up'): Timed => ({ atMs, input: { type: 'key', code, key: KEYS[code] ?? code, phase } });
export const look = (atMs: number, delta: Size): Timed => ({ atMs, input: { type: 'motion', delta } });
export function drag(fromMs: number, from: Size, by: Size, steps: number, everyMs: number, button: 'primary' | 'secondary'): Timed[] {
  const at = (k: number): Size => [from[0] + (by[0] * k) / steps, from[1] + (by[1] * k) / steps];
  const moves = Array.from({ length: steps }, (_, k) => moveTo(fromMs + everyMs * (k + 1), at(k + 1)));
  return [press(fromMs, from, button), ...moves, release(fromMs + everyMs * steps, at(steps), button)];
}

export const eventOf = (s: Sent): JsonObject => (s.call['call'] === 'input' && isObject(s.call['event']) ? s.call['event'] : {});
function sentBy(report: Report): Sent[] {
  if (report.sent === null) return expect.fail(`the app's report lists no call it made on the hub's canvas (calls, README: The surface under test), so nothing it sent the hub can be read; the report holds ${short(Object.keys(report.raw))}`);
  return report.sent;
}
export const inputsSent = (report: Report): Sent[] => sentBy(report).filter((s) => s.call['call'] === 'input');
export const scopesSent = (report: Report): Sent[] => sentBy(report).filter((s) => s.call['call'] === 'scope');
export const sentText = (report: Report): string => short(inputsSent(report).map((s) => ({ at_ms: Math.round(s.atMs), ...eventOf(s) })), 1500);
export function drawnAt(report: Report, layer: string, fromMs: number): { frame: Frame; camera: Camera } | undefined {
  for (const frame of report.frames) {
    const camera = frame.atMs >= fromMs ? frame.slots.find((s) => s.layer === layer)?.camera : undefined;
    if (camera) return { frame, camera };
  }
  return undefined;
}
export const slotCameraText = (report: Report, layer: string): string => {
  const drawn = report.frames.filter((f) => f.slots.some((s) => s.layer === layer));
  return drawn.length === 0 ? `no frame painted the layer's slot (${report.frames.length} frames)` : `${drawn.length} frames painted the layer's slot; ${drawn.filter((f) => f.slots.some((s) => s.camera !== null)).length} of them give the pose drawn (slots[].camera)`;
};

export function picture(path: string, what: string): Image {
  expect(existsSync(path), `${what} is a file: ${redact(path)}`).toBe(true);
  return decodePng(readFileSync(path), what);
}

export interface Fixture { id: string; document: JsonObject }
const SESSION = 'sess-5805';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-5805', name: 'Test agent: the axis widget', process: { pid: 5800, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 5800, ppid: 1, start: 1_000 }];
const MS = FLICKS / 1000;
export function showScenario(evidence: string, f: Fixture, rect: Box, window: Size, calls: JsonObject[]): JsonObject {
  const display: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, window[0], window[1]], scale: 2, refresh_hz: 60, next_vsync: FLICKS / 60, color_space: 'p3' };
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: { lead: 2 * MS, check: MS / 2 }, displays: [display], window: [...window],
    panels: { p1: { rect: [...rect] } }, docs: { [f.id]: { panel: 'p1' } },
    calls: [{ call: 'deep_show', session: SESSION, doc: f.id, document: f.document, include: ['issues'], at: MS }, ...calls],
  };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: deep-show run exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = obj(JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? 'null') as JsonValue, `${what}: deep-show run's answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario: ${short(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  const first = replies[0];
  expect(first?.['outcome'], `${what}: the fixture is presented: ${short(first?.['issues'] ?? first, 2000)}`).toBe('presented');
  return replies;
}
export function runScreen(bin: string, sc: JsonObject, out: string, t: number, what: string): Image | string {
  const r = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify({ ...sc, out, t, scale: 1 })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  let reply: JsonValue;
  try { reply = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue; } catch { reply = (r.stdout ?? '').slice(0, 400); }
  if (isObject(reply) && reply['code'] === 'unsupported_platform') return `${what}: the window picture draws on macOS's Metal device; this is ${process.platform}`;
  const o = obj(reply, `${what}: deep-show screen's answer (stderr ${redact((r.stderr ?? '').slice(-800))})`);
  expect(o['ok'], `${what}: deep-show screen draws the window: ${short(o)}`).toBe(true);
  return picture(out, `${what}: the window picture`);
}
export const stored = (evidence: string, sha: string): Buffer => readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)));
