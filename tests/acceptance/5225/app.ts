import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { docId, figure } from '../4215/core.mjs';
import { revision } from './reply.mjs';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const NODE = process.execPath;
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
export const PANEL = [0, 0, 800, 600];
const APP_BUILD = ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'canvas-fixture'];
const SHOW_BUILD = ['build', '--locked', '--bin', 'deep-show'];

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const short = (v: unknown, n = 600): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const rootOf = (home: string): string => join(home, '.deepbuild');
export const sameDoc = (a: unknown, b: string): boolean => String(a).toLowerCase() === b.toLowerCase();

const made: string[] = [];
const owned = new Set<number>();
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh5225-'));
  made.push(dir);
  return dir;
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}
async function stopOwned(): Promise<void> {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  const deadline = Date.now() + 15_000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const targetDir = (): string => resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function cargo(args: string[]): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  return r.status === 0 ? '' : `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}`;
}

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('TMUX') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

interface Ran { code: number | null; stdout: string; stderr: string }
function run(args: string[], env: NodeJS.ProcessEnv, timeoutMs: number): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(NODE, args, { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); done({ code: null, stdout, stderr: `${stderr}\n${e.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); done({ code, stdout, stderr }); });
  });
}

interface Hub { pid: number; home: string; socket: string; child: ChildProcess; output(): string }
async function startHub(home: string, world: string): Promise<Hub> {
  const confirm = join(dirname(home), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_SHOW: world });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((done) => {
    let first = '';
    const timer = setTimeout(() => done(false), 120_000);
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      try { done((JSON.parse(first.split('\n')[0]!) as JsonObject)['ready'] === true); } catch { done(false); }
    });
    child.on('exit', () => { clearTimeout(timer); done(false); });
  });
  if (!ready || !child.pid) throw Error(`BLOCKED: the hub didn't start: ${out.slice(0, 2000)}`);
  return { pid: child.pid, home, socket: join(rootOf(home), 'hub.sock'), child, output: () => out };
}

function callAsApp(hub: Hub, method: string, params: JsonObject): Promise<JsonObject> {
  const token = readFileSync(join(rootOf(hub.home), 'app', 'hub.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = connect(hub.socket);
    const id = 't5225#1';
    let buffer = '';
    const end = (error?: Error, value?: JsonObject): void => { clearTimeout(timer); sock.destroy(); if (error) fail(error); else done(value ?? {}); };
    const timer = setTimeout(() => end(Error(`BLOCKED: the hub gave no reply to ${method} as the app within 60 s`)), 60_000);
    sock.setEncoding('utf8');
    sock.on('error', (e) => end(Error(`BLOCKED: the hub's socket: ${e.message}`)));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line: JsonObject;
        try { line = JSON.parse(buffer.slice(0, i)) as JsonObject; } catch { line = {}; }
        buffer = buffer.slice(i + 1);
        if (line['hello'] === 'deep-hub') sock.write(`${JSON.stringify({ v: 1, hello: 'app', token })}\n`);
        else if (line['role'] === 'app') sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
        else if (line['id'] === id && isObject(line['result'])) return end(undefined, line['result']);
        else if (line['id'] === id || 'error' in line) return end(Error(`BLOCKED: the hub refused ${method} as the app: ${short(line)}`));
      }
    });
  });
}

async function showByYou(home: string, tmp: string, doc: string, document: JsonObject): Promise<JsonObject> {
  const file = join(tmp, `document-${doc}.json`);
  writeFileSync(file, JSON.stringify(document));
  let said = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt > 0) await sleep(2000);
    const ran = await run([CLI, 'show', '--doc', doc, '--document', file, '--json'], childEnv(home), 300_000);
    const last = ran.stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
    said = `exit ${ran.code}; stdout: ${ran.stdout.slice(0, 400)}; stderr: ${ran.stderr.slice(0, 800)}`;
    let reply: JsonObject | undefined;
    try { reply = last === undefined ? undefined : (JSON.parse(last) as JsonObject); } catch { reply = undefined; }
    if (reply !== undefined && !/not ready/i.test(short(reply))) return reply;
  }
  throw Error(`BLOCKED: deep show of ${doc} printed no JSON reply (${said})`);
}

export interface Handed { home: string; evidence: string; whole: JsonObject; presented: JsonObject[] }

async function showPanelThenWholeRevision(count: number): Promise<Handed> {
  const built = cargo(SHOW_BUILD);
  if (built !== '') throw Error(`BLOCKED: the hub's canvas core didn't build: ${built}`);
  if (!existsSync(join(REPO, 'target', 'debug', 'deep-show'))) throw Error(`BLOCKED: the hub looks for its canvas core under ${join(REPO, 'target')} and cargo built it under ${targetDir()}; run without CARGO_TARGET_DIR`);
  if (!existsSync(CLI)) throw Error(`BLOCKED: the built CLI isn't at ${CLI}; run npm run build --workspaces first`);
  const tmp = tempDir();
  const home = join(tmp, 'h');
  mkdirSync(home);
  const world = join(tmp, 'world.json');
  const docs = Object.fromEntries(Array.from({ length: count }, (_, i) => [docId(i + 1), { panel: 'main' }]));
  writeFileSync(world, `${JSON.stringify({ panels: { main: { rect: PANEL } }, docs })}\n`);
  const hub = await startHub(home, world);
  try {
    for (let n = 1; n <= count; n++) {
      const shown = await showByYou(home, tmp, docId(n), figure(n));
      if (shown['outcome'] !== 'presented') throw Error(`BLOCKED: deep show of document ${n} of ${count} wasn't presented: ${short(shown, 1500)}`);
    }
    const whole = await showByYou(home, tmp, docId(1), revision(1, 1));
    if (whole['outcome'] !== 'presented') throw Error(`BLOCKED: the whole revision of document 1 wasn't presented: ${short(whole, 1500)}`);
    const taken = await callAsApp(hub, 'canvas.drawn', {});
    const presented = (Array.isArray(taken['presented']) ? taken['presented'] : []).filter(isObject);
    return { home, evidence: join(rootOf(home), 'evidence'), whole, presented };
  } finally {
    try { process.kill(hub.pid, 'SIGTERM'); } catch { }
    const deadline = Date.now() + 15_000;
    while (alive(hub.pid) && Date.now() < deadline) await sleep(20);
    if (alive(hub.pid)) try { process.kill(hub.pid, 'SIGKILL'); } catch { }
    owned.delete(hub.pid);
  }
}

export function useHanded(count: number): () => Handed {
  let handed: Handed | undefined;
  let error = 'the hub was not run here';
  beforeAll(async () => {
    if (process.platform !== 'darwin') return;
    try { handed = await showPanelThenWholeRevision(count); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  }, 3_600_000);
  afterAll(stopOwned, 120_000);
  return () => {
    if (!handed) throw Error(error.startsWith('BLOCKED') ? error : `BLOCKED: ${error}`);
    return handed;
  };
}

export function useApp(): () => string {
  let dir = '';
  let error = 'not built here';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-5225-bin-'));
    error = cargo(APP_BUILD);
    if (error === '') copyFileSync(join(targetDir(), 'release', 'deep-app'), join(dir, 'deep-app'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, `it builds: cargo ${APP_BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-app');
  };
}

export interface LastFrame { frames: number; pictures: string[]; handed: number }

export function lastFrameOfApp(bin: string, handed: Handed, runMs: number): LastFrame {
  const file = join(handed.home, 'scenario.json');
  const scenario = { evidence: handed.evidence, window: [PANEL[2], PANEL[3]], decode_ms: 0, run_ms: runMs, revisions: handed.presented.map((presented) => ({ at_ms: 0, presented })) };
  writeFileSync(file, JSON.stringify(scenario));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: handed.home };
  delete env['DEEP_CANVAS_PLANT'];
  const r = spawnSync(bin, ['--canvas', file], { env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: runMs + 180_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`INCONCLUSIVE: deep-app --canvas did not finish: ${r.error.message}; ${(r.stderr ?? '').slice(-600)}`);
  const line = (r.stdout ?? '').split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && line !== undefined, `deep-app --canvas reports one line and exits 0; exit ${r.status}: ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const report = JSON.parse(line!) as JsonObject;
  const frames = (Array.isArray(report['frames']) ? report['frames'] : []).filter(isObject);
  const last = frames.at(-1);
  if (!last) throw Error(`INCONCLUSIVE: deep-app --canvas reported no frame: ${short(report)}`);
  const pictures = (Array.isArray(last['pictures']) ? last['pictures'] : []).filter((p): p is string => typeof p === 'string');
  return { frames: frames.length, pictures, handed: Array.isArray(report['handed']) ? report['handed'].length : 0 };
}
