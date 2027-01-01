import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import { CUBE, outputs, sha256, step, type Line } from './cad.ts';

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;
const KIND = 'tessellate';
export const AC5 = 'AC5 #470.ce7acad1';

const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function ok(failure: string, what: string): void {
  expect(failure, what).toBe('');
}

const made: string[] = [];
const owned = new Map<number, ChildProcess>();
function own(child: ChildProcess): void {
  if (!child.pid) return;
  owned.set(child.pid, child);
  child.on('exit', () => owned.delete(child.pid!));
}
function exited(child: ChildProcess, ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    // deadline: a child that ignores SIGTERM is killed after this bound instead of hanging the suite's teardown
    const timer = setTimeout(resolve, ms);
    child.on('exit', () => { clearTimeout(timer); resolve(); });
  });
}
afterAll(async () => {
  const children = [...owned.values()];
  for (const c of children) try { process.kill(c.pid!, 'SIGTERM'); } catch {  }
  await Promise.all(children.map((c) => exited(c, 5000)));
  for (const c of children) if (c.exitCode === null && c.signalCode === null) try { process.kill(c.pid!, 'SIGKILL'); } catch {  }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh470-'));
  made.push(dir);
  return dir;
}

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

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    // deadline: a program that never exits is killed and read as a failure, not waited on forever
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

async function deepHook(): Promise<string> {
  const path = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook');
  if (existsSync(path)) return '';
  const r = await runProgram(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '1440', '--', join(REPO, 'scripts/lease'), 'cargo', 'build', '--locked', '-p', 'deep-hook'], {
    cwd: REPO,
    env: { ...process.env, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0', DEEP_LEASE_WAIT: '1440' },
    timeoutMs: 1440 * 60_000,
  });
  if (r.code !== 0) return `BLOCKED: cargo build -p deep-hook (through scripts/throttle.mjs build) exits ${String(r.code)}: ${r.stderr.slice(-2500)}; this is not a pass`;
  return existsSync(path) ? '' : `BLOCKED: cargo built deep-hook and ${path} isn't there; this is not a pass`;
}

async function startHub(home: string, env: Record<string, string>): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: a hub that never prints its ready line is read as BLOCKED instead of hanging the test
    const timer = setTimeout(() => resolve(undefined), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
}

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
      // deadline: a request deep mcp never answers fails the test instead of hanging it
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
  own(child);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-470', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init).slice(0, 900)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; project: string; mcp: Mcp }
const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

async function openWorld(): Promise<World | string> {
  if (!existsSync(CLI)) return `BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`;
  const hook = await deepHook();
  if (hook) return hook;
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  let w: World;
  try {
    await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
    w = { tmp, home, project, mcp: await startMcp(home, project) };
  } catch (e) { return `${message(e).startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${message(e).split('\n')[0]}; this is not a pass`; }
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
    } catch (e) { return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${message(e).split('\n')[0]}`; }
    const k = kinds[KIND];
    if (!k || !isObject(k.schema?.params)) return `packages/jobs/asset-tools registers no job kind ${KIND} with a params schema`;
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

export async function installStub(w: World, tool: string, insideOut?: number): Promise<void> {
  const kind = await tessellateKind();
  ok(typeof kind === 'string' ? kind : '', `the kind ${KIND} is registered by packages/jobs/asset-tools`);
  const { packageDigest } = await import(pathToFileURL(join(REPO, 'packages/extension-host/src/index.ts')).href) as { packageDigest: (dir: string) => string };
  const dir = join(w.tmp, `stub-${tool.replace(/\W/g, '-')}`);
  cpSync(join(FIXTURES, 'stub'), dir, { recursive: true });
  unfixture(dir);
  const plan = fixtureAnswers(kind as Line);
  plan[sha256(step())] = outputs(tool, insideOut);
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
}

export interface Reply { isError: boolean; value: Line; text: string }
export async function tessellate(w: World, tool: string): Promise<Reply> {
  const path = join(w.tmp, CUBE.file);
  writeFileSync(path, step());
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'run', kind: KIND, tool, params: JSON.stringify({ from: 'step' }), inputs: [{ name: 'file', sha256: null, path }] } });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export function proof(name: string, value: unknown): void {
  const dir = join(tmpdir(), 'deep-470-ac5-b-proof');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), `${JSON.stringify(value, null, 2)}\n`);
}
