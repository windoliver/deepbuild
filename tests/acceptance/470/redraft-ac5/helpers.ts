import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import { answer, sha256, step, type Answer, type Line, type Model } from './cad.ts';

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;
export const KIND = 'tessellate';
export const AC5 = 'AC5 #470.ce7acad1';

function sleep(ms: number): void {
  // deadline: the pause paces the clock-bounded poll for started processes to exit
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
export const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

export function ok(failure: string, what: string): void {
  expect(failure, what).toBe('');
}

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh470r5-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {  }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) {
    // deadline: paces a poll that ends when every started process has exited or the deadline passes
    sleep(50);
  }
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs?: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    // deadline: a program that never exits is killed so the test fails instead of hanging
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? TIMEOUT);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

function deepHookMissing(): string {
  const path = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook');
  return existsSync(path) ? '' : `BLOCKED: ${path} is missing; build it with \`scripts/lease cargo build --locked -p deep-hook\` first; this is not a pass`;
}

interface HubProcess { pid: number; socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: a hub that never prints its ready line reads BLOCKED instead of hanging
    const timer = setTimeout(() => resolve(undefined), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch {  }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  }
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
}

async function control(w: World, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let stepNo = 0;
    // deadline: a hub that never answers reads BLOCKED instead of hanging
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: the hub gave no answer to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (stepNo === 0) { stepNo = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
        else if (stepNo === 1) { stepNo = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
}

async function processesSince(w: World, after: number): Promise<{ count: number; last: number }> {
  const all: Line[] = [];
  for (let from = after; ;) {
    const reply = await control(w, 'events.read', { after: from, limit: 1000 });
    if (reply.error) throw Error(`BLOCKED: events.read was refused: ${show(reply.error)}`);
    const page = (reply.result?.events ?? []) as Line[];
    all.push(...page);
    if (page.length < 1000) break;
    from = page[page.length - 1]!.log_pos;
  }
  return { count: all.filter((e) => e.kind === 'process.starting').length, last: all.length ? Math.max(...all.map((e) => Number(e.log_pos))) : after };
}

export interface Outcome { isError: boolean; value: Line; text: string }
class Mcp {
  private lines: string[] = [];
  private wakers = new Set<() => void>();
  private n = 0;
  constructor(readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) { this.lines.push(buffer.slice(0, i)); buffer = buffer.slice(i + 1); }
      for (const w of [...this.wakers]) w();
    });
    child.stdin!.on('error', () => undefined);
  }
  request(method: string, params: Line, timeoutMs = TIMEOUT): Promise<Line> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      // deadline: a deep mcp that never replies fails the test instead of hanging
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs);
      const check = () => {
        const found = this.lines.map((l) => parse(l)).find((l) => l?.id === id);
        if (found) { clearTimeout(timer); this.wakers.delete(check); resolve(found); }
        else if (this.child.exitCode !== null) { clearTimeout(timer); this.wakers.delete(check); reject(Error(`deep mcp exited ${this.child.exitCode}`)); }
      };
      this.wakers.add(check);
      check();
    });
  }
  notify(method: string): void { this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params: {} })}\n`); }
}
async function startMcp(home: string, cwd: string): Promise<Mcp> {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-470-ac5', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; project: string; hub: HubProcess; mcp: Mcp }

const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

async function openWorld(): Promise<World | string> {
  if (!existsSync(CLI)) return `BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`;
  const hook = deepHookMissing();
  if (hook) return hook;
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  let w: World;
  try {
    const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
    const mcp = await startMcp(home, project);
    w = { tmp, home, project, hub, mcp };
  } catch (e) { return `${message(e).startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${first(message(e))}; this is not a pass`; }
  const ran = await install(w, PLUGIN);
  if (ran.code !== 0) return `BLOCKED: deep install packages/jobs/asset-tools didn't load it: ${shown(ran)}; this is not a pass`;
  return w;
}

let opened: Promise<World | string> | undefined;
export async function hub(): Promise<World> {
  opened ??= openWorld();
  const w = await opened;
  ok(typeof w === 'string' ? w : '', 'a hub runs with packages/jobs/asset-tools installed');
  return w as World;
}

async function job(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

let kindSeen: Promise<Line | string> | undefined;
function tessellateKind(): Promise<Line | string> {
  kindSeen ??= (async () => {
    const kinds: Record<string, Line> = {};
    const deep = new Proxy({}, {
      get: (_target, name) => {
        if (name === 'then') return undefined;
        if (name === 'registerJob') return async (k: unknown, descriptor: unknown) => { kinds[String(k)] = JSON.parse(JSON.stringify(descriptor ?? {})) as Line; };
        return async () => undefined;
      },
    });
    try {
      const plugin = await import(pathToFileURL(join(PLUGIN, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
      await plugin.default?.(deep);
    } catch (e) { return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${first(message(e))}`; }
    const k = kinds[KIND];
    if (!k || !isObject(k.schema?.params)) return `packages/jobs/asset-tools registers no job kind ${KIND} with a params schema; it registers ${Object.keys(kinds).join(', ') || 'none'}`;
    return k;
  })();
  return kindSeen;
}

function fixtureAnswers(kind: Line): Record<string, Record<string, string>> {
  const plan: Record<string, Record<string, string>> = {};
  for (const f of (Array.isArray(kind.qualification?.fixtures) ? kind.qualification.fixtures : []) as Line[]) {
    const given = Array.isArray(f.inputs?.file) ? f.inputs.file[0] : f.inputs?.file;
    const bytes = typeof given === 'string' ? Buffer.from(given, 'utf8') : isObject(given) && typeof given.base64 === 'string' ? Buffer.from(given.base64, 'base64') : undefined;
    if (!bytes || !isObject(f.expect)) continue;
    plan[sha256(bytes)] ??= Object.fromEntries(Object.entries(f.expect as Record<string, string>).map(([n, t]) => [n, Buffer.from(t, 'utf8').toString('base64')]));
  }
  return plan;
}

function unfixture(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (lstatSync(path).isDirectory()) unfixture(path);
    else if (name.endsWith('.fixture')) renameSync(path, join(dir, name.slice(0, -'.fixture'.length)));
  }
}

export async function installStub(w: World, tool: string, model: Model, insideOut: number | null): Promise<Answer> {
  const kind = await tessellateKind();
  ok(typeof kind === 'string' ? kind : '', `the kind ${KIND} is registered by packages/jobs/asset-tools`);
  const { packageDigest } = await import(new URL('../../../../packages/extension-host/src/index.ts', import.meta.url).href) as { packageDigest: (dir: string) => string };
  const dir = join(w.tmp, `stub-${tool.replace(/\W/g, '-')}`);
  cpSync(join(FIXTURES, 'stub'), dir, { recursive: true });
  unfixture(dir);
  const plan = fixtureAnswers(kind as Line);
  const a = answer(model, insideOut);
  plan[sha256(step(model))] = a.outputs;
  writeFileSync(join(dir, 'tool', 'plan.json'), `${JSON.stringify(plan)}\n`);
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ tool, params: (kind as Line).schema.params })}\n`);
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Line;
  manifest.id = `test/${tool.split('@')[0]}`;
  manifest.job_tools = [{ kind: KIND, tool }];
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  const ran = await install(w, dir);
  ok(ran.code === 0 ? '' : `deep install of the stub ${tool} was refused: ${shown(ran)}`, `the stub ${tool} joins ${KIND}`);
  return a;
}

export interface Run { outcome: Outcome; started: number }
export async function runJob(w: World, tool: string, model: Model): Promise<Run> {
  const path = join(w.tmp, `${tool.replace(/\W/g, '-')}-${model.file}`);
  writeFileSync(path, step(model));
  const before = (await processesSince(w, 0)).last;
  const outcome = await job(w, { op: 'run', kind: KIND, tool, params: JSON.stringify({ from: 'step' }), inputs: [{ name: 'file', sha256: null, path }] });
  return { outcome, started: (await processesSince(w, before)).count };
}

export const statusOf = (o: Outcome): string => String(o.value.status ?? (o.isError ? 'error' : ''));
export const reasonOf = (o: Outcome): string => String(o.value.reason ?? '');
export const brief = (r: Run): string => `${r.started} process${r.started === 1 ? '' : 'es'} started; reply ${r.outcome.text.slice(0, 1500)}`;

export function stored(w: World, sha: string): boolean {
  return existsSync(join(w.home, '.deepbuild', 'evidence', sha.slice(0, 2), sha.slice(2)));
}

const PROOF_DIR = join(tmpdir(), 'deep-470-redraft-ac5-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
