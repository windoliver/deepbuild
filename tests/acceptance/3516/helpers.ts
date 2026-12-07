import { spawn, spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, type TestContext } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Box = [number, number, number, number];
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
const NODE = process.execPath;
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');

export const AC1 = 'AC1 #3516.1a7472fb';
export const AC2 = 'AC2 #3516.fd332492';
export const AC3 = 'AC3 #3516.09d15816';
export const AC4 = 'AC4 #3516.4f2c0277';

const FLICKS_A_SECOND = 705_600_000;
export const flicks = (seconds: number): number => Math.round(seconds * FLICKS_A_SECOND);
export const flicksToMs = (t: number): number => (t * 1000) / FLICKS_A_SECOND;
export const docId = (n: number): string => `01JB3516D${String(n).padStart(17, '0')}`;
export const PANEL: Box = [0, 0, 480, 360];
export const WINDOW: Size = [480, 360];

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const quietly = (step: () => void): void => { try { step(); } catch { return; } };

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const short = (value: JsonValue | undefined, n = 600): string => JSON.stringify(value)?.slice(0, n) ?? 'undefined';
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
export function count(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isInteger(value) && value >= 0, `${what} is a whole number at or above 0, got ${short(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value === 'string' && value !== '', `${what} is text, got ${short(value)}`).toBe(true);
  return value as string;
}

export const blocked = (why: string): Error => Error(`BLOCKED: ${why}`);

export function onMacos(ctx: TestContext): void {
  if (process.platform !== 'darwin') ctx.skip(`BLOCKED: the app's window and its GPU-layer views draw on macOS's Metal device; this is ${process.platform}, with no GPU to draw on`);
}

const PROOF_DIR = join(tmpdir(), 'deep-3516-proof');
export function proof(name: string, value: JsonValue): string {
  mkdirSync(PROOF_DIR, { recursive: true });
  const file = join(PROOF_DIR, name);
  writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`);
  return file;
}
export const said = (line: string): void => console.log(`PROOF #3516 ${line}`);

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3516-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
async function stopOwnedAndRemoveFolders(): Promise<void> {
  for (const pid of owned) quietly(() => process.kill(pid, 'SIGTERM'));
  const deadline = Date.now() + 15_000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) quietly(() => process.kill(pid, 'SIGKILL'));
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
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

const buildEnv = (): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});
function cargo(args: string[]): string {
  const r = spawnSync('cargo', args, { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status === 0) return '';
  const told = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading|Finished/.test(l)).join('\n');
  return `cargo ${args.join(' ')} failed:\n${told.slice(0, 4000)}`;
}
const targetDir = (): string => resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const APP_BUILD = ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'canvas-fixture'];
const HUB_BUILDS = [['build', '--locked', '--bin', 'deep-show'], ['build', '--locked', '-p', 'deep-hook', '--bin', 'deep-hook']];
const HUB_PARTS = ['deep-show', 'deep-hook'];

export function useApp(): () => string {
  let dir = '';
  let error = 'not built here';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-3516-bin-'));
    error = cargo(APP_BUILD);
    if (error === '') copyFileSync(join(targetDir(), 'release', 'deep-app'), join(dir, 'deep-app'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, `it builds: cargo ${APP_BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-app');
  };
}

export function cleanUpAfterTheFile(): void {
  afterAll(stopOwnedAndRemoveFolders, 120_000);
}

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('TMUX') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('GIT_') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

function appEnv(home: string, planted: string | undefined): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_') && !key.startsWith('GIT_')) env[key] = value;
  return { ...env, HOME: home, ...(planted ? { DEEP_CANVAS_PLANT: planted } : {}) };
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

let hubsPartsBuilt: string | undefined;
function requireTheHubsParts(): void {
  hubsPartsBuilt ??= HUB_BUILDS.map(cargo).find((error) => error !== '') ?? '';
  if (hubsPartsBuilt !== '') throw blocked(`what the hub runs didn't build: ${hubsPartsBuilt}`);
  const real = (path: string): string => { try { return realpathSync(path); } catch { return path; } };
  const missing = HUB_PARTS.filter((part) => !existsSync(join(REPO, 'target', 'debug', part)));
  if (real(targetDir()) !== real(join(REPO, 'target')) || missing.length > 0) {
    throw blocked(`the hub looks for ${HUB_PARTS.join(' and ')} under ${join(REPO, 'target')} (packages/hub/src/canvas.ts, paths.ts) and cargo built under ${targetDir()}, where ${missing.join(' and ') || 'neither'} is missing there; run without CARGO_TARGET_DIR`);
  }
  if (!existsSync(CLI)) throw blocked(`the built CLI isn't at ${CLI}; run npm run build --workspaces first`);
}

export async function hubShowing(doc: string): Promise<Hub> {
  requireTheHubsParts();
  const tmp = tempDir();
  const home = join(tmp, 'h');
  mkdirSync(home);
  const world = join(tmp, 'world.json');
  writeFileSync(world, `${JSON.stringify({ panels: { main: { rect: PANEL } }, docs: { [doc]: { panel: 'main' } } })}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_SHOW: world });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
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
  if (!ready || !child.pid) throw blocked(`the hub didn't start: ${out.slice(0, 2000)}`);
  const root = join(home, '.deepbuild');
  return { pid: child.pid, home, socket: join(root, 'hub.sock'), evidence: join(root, 'evidence'), output: () => out };
}

export async function stopHub(hub: Hub): Promise<void> {
  try { process.kill(hub.pid, 'SIGTERM'); } catch { owned.delete(hub.pid); return; }
  const deadline = Date.now() + 15_000;
  while (alive(hub.pid) && Date.now() < deadline) await sleep(20);
  if (alive(hub.pid)) quietly(() => process.kill(hub.pid, 'SIGKILL'));
  while (alive(hub.pid)) await sleep(20);
  owned.delete(hub.pid);
}

let calls = 0;
function asTheApp(hub: Hub, method: string, params: JsonObject): Promise<JsonObject> {
  const token = readFileSync(join(hub.home, '.deepbuild', 'app', 'hub.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = connect(hub.socket);
    const id = `t3516#${++calls}`;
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

async function deepShow(hub: Hub, doc: string, file: string): Promise<JsonObject> {
  const args = [CLI, 'show', '--doc', doc, '--document', file, '--json'];
  let reply: JsonObject | undefined;
  let told = '';
  for (let attempt = 0; attempt < 5 && (reply === undefined || /not ready/i.test(short(reply))); attempt++) {
    if (attempt > 0) await sleep(2000);
    const ran = await run(NODE, args, childEnv(hub.home), 900_000);
    const last = ran.stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
    told = `exit ${ran.code}; stdout: ${ran.stdout.slice(0, 400)}; stderr: ${ran.stderr.slice(0, 800)}`;
    try { reply = last === undefined ? undefined : (JSON.parse(last) as JsonObject); } catch { reply = undefined; }
  }
  if (reply === undefined) throw blocked(`deep show printed no JSON reply (${told}); the hub said: ${hub.output().slice(-800)}`);
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(reply['outcome'], `deep show of ${file} says presented; it answered ${short(reply, 1500)}`).toBe('presented');
  expect(errors, `deep show of ${file} names no error`).toEqual([]);
  return reply;
}

export interface Presentation { presented: JsonObject; rev: number; layer: string }
export async function shownByTheHub(hub: Hub, doc: string, file: string): Promise<Presentation> {
  const reply = await deepShow(hub, doc, file);
  const drawn = (await asTheApp(hub, 'canvas.drawn', {}))['presented'];
  const ours = (Array.isArray(drawn) ? drawn : []).filter((p): p is JsonObject => isObject(p) && String(p['doc']).toLowerCase() === doc.toLowerCase());
  const presented = ours.at(-1);
  expect(presented, `the hub presents the document's revision to the app (canvas.drawn); it presented ${short(drawn, 1500)}`).toBeDefined();
  const p = presented!;
  const layers = arr(p['layers'], 'the presented revision\'s layers').map((l, i) => obj(l, `layers[${i}]`));
  const own = layers.filter((l) => String(l['doc']).toLowerCase() === doc.toLowerCase());
  expect(own.length, `one presented layer is the document's own, its 3D writer layer; the layers are ${short(layers, 1500)}`).toBe(1);
  const rev = count(p['rev'], 'the presented revision\'s rev');
  expect(reply['rev'], 'the revision deep show made is the one the hub presents to the app').toBe(rev);
  return { presented: p, rev, layer: str(own[0]!['layer'], 'the 3D writer layer\'s ID') };
}

export interface Slot { layer: string; frameSeq: number; t: number; viewT: number }
export interface Finished { layer: string; frameSeq: number; doneMs: number }
export interface WindowFrame { index: number; atMs: number; slots: Slot[] }
export interface Report { refreshMs: number; frames: WindowFrame[]; finished: Finished[]; handedAtMs: Map<number, number>; resizedAtMs: number[]; raw: JsonObject }

function parseReport(line: string, what: string): Report {
  const raw = obj(JSON.parse(line) as JsonValue, `${what}: its report line`);
  const frames = arr(raw['frames'], `${what}: frames`).map((f, k) => {
    const at = `${what}: frames[${k}]`;
    const x = obj(f, at);
    const slots = arr(x['slots'], `${at}.slots`).map((s, i) => {
      const y = obj(s, `${at}.slots[${i}]`);
      return {
        layer: str(y['layer'], `${at}.slots[${i}].layer`),
        frameSeq: count(y['frame_seq'], `${at}.slots[${i}].frame_seq`),
        t: count(y['t'], `${at}.slots[${i}].t`),
        viewT: count(y['view_t'], `${at}.slots[${i}].view_t`),
      };
    });
    return { index: k, atMs: num(x['at_ms'], `${at}.at_ms`), slots };
  });
  const finished = arr(raw['finished'], `${what}: finished`).map((d, i) => {
    const y = obj(d, `${what}: finished[${i}]`);
    return { layer: str(y['layer'], `${what}: finished[${i}].layer`), frameSeq: count(y['frame_seq'], `${what}: finished[${i}].frame_seq`), doneMs: num(y['done_ms'], `${what}: finished[${i}].done_ms`) };
  });
  const refreshNs = num(raw['refresh_ns'], `${what}: refresh_ns`);
  expect(refreshNs, `${what}: refresh_ns is the display's refresh period`).toBeGreaterThan(0);
  const handed = new Map(arr(raw['handed'], `${what}: handed`).map((h, i) => {
    const y = obj(h, `${what}: handed[${i}]`);
    return [count(y['rev'], `${what}: handed[${i}].rev`), num(y['at_ms'], `${what}: handed[${i}].at_ms`)] as const;
  }));
  const resized = raw['resized'] === undefined ? [] : arr(raw['resized'], `${what}: resized`).map((r, i) => num(obj(r, `${what}: resized[${i}]`)['at_ms'], `${what}: resized[${i}].at_ms`));
  return { refreshMs: refreshNs / 1e6, frames, finished, handedAtMs: handed, resizedAtMs: resized, raw };
}

type AppRun = { kind: 'report'; line: string } | { kind: 'ended'; how: string };
let scenarios = 0;
async function runTheApp(bin: string, home: string, scenario: JsonObject, timeoutMs: number, planted?: string): Promise<AppRun> {
  const file = join(home, `scenario-${++scenarios}.json`);
  writeFileSync(file, JSON.stringify(scenario));
  const ran = await run(bin, ['--canvas', file], appEnv(home, planted), timeoutMs);
  const line = ran.stdout.split('\n').reverse().find((l) => l.startsWith('{'));
  if (ran.code === 0 && line !== undefined) return { kind: 'report', line };
  return { kind: 'ended', how: `${ran.timedOut ? `it printed no report within ${Math.round(timeoutMs / 1000)} s` : `it exited ${ran.code}`}: ${ran.stderr.slice(-1500)}` };
}

async function whyTheWindowDrawsNothing(bin: string): Promise<string> {
  const home = mkdtempSync(join(tmpdir(), 'deep-3516-probe-'));
  try {
    mkdirSync(join(home, 'evidence'));
    const ran = await runTheApp(bin, home, { evidence: join(home, 'evidence'), window: WINDOW, decode_ms: 0, run_ms: 300, revisions: [] }, 90_000);
    if (ran.kind === 'ended') return `the app's window drew no frame with nothing to show (no display, a locked screen, a hidden window or no Metal device): ${ran.how}`;
    const report = JSON.parse(ran.line) as JsonObject;
    return Array.isArray(report['frames']) && report['frames'].length > 0 ? '' : 'the app\'s window reported no frame with nothing to show';
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

let windowProbed: Promise<string> | undefined;
export interface Drawing {
  hub: Hub;
  runMs: number;
  revisions: readonly { atMs: number; p: Presentation }[];
  resizes?: readonly { atMs: number; window: Size }[];
  planted?: string;
}

export async function windowFramesOf(ctx: TestContext, bin: string, o: Drawing): Promise<Report> {
  const why = await (windowProbed ??= whyTheWindowDrawsNothing(bin));
  if (why !== '') ctx.skip(`BLOCKED: ${why}`);
  const what = `deep-app --canvas with draws: on_ask${o.planted ? ` and DEEP_CANVAS_PLANT=${o.planted}` : ''}`;
  const scenario: JsonObject = {
    evidence: o.hub.evidence, window: WINDOW, decode_ms: 0, run_ms: o.runMs, draws: 'on_ask',
    revisions: o.revisions.map((r) => ({ at_ms: r.atMs, presented: r.p.presented })),
    ...(o.resizes ? { resizes: o.resizes.map((r) => ({ at_ms: r.atMs, window: r.window })) } : {}),
  };
  const ran = await runTheApp(bin, o.hub.home, scenario, o.runMs + 240_000, o.planted);
  if (ran.kind === 'ended') {
    const now = await whyTheWindowDrawsNothing(bin);
    if (now !== '') ctx.skip(`BLOCKED: ${what} ended without a report and the window no longer draws: ${now}`);
    expect.fail(`${what} ended without a report on a machine whose window draws: ${ran.how}`);
  }
  return parseReport(ran.line, what);
}

export const slotOf = (frame: WindowFrame, layer: string): Slot | undefined => frame.slots.find((s) => s.layer === layer);
export const firstFramePainting = (report: Report, layer: string): WindowFrame | undefined => report.frames.find((f) => slotOf(f, layer) !== undefined);
