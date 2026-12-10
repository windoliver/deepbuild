import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 1_200_000;

export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh5086a-'));
  made.push(dir);
  return dir;
}
const owned = new Map<number, ChildProcess>();
const own = (child: ChildProcess): void => {
  if (!child.pid) return;
  owned.set(child.pid, child);
  child.on('exit', () => owned.delete(child.pid!));
};
const exited = (child: ChildProcess, ms: number): Promise<void> => new Promise((resolve) => {
  if (child.exitCode !== null || child.signalCode !== null) return resolve();
  const timer = setTimeout(resolve, ms); // deadline: a child that ignores SIGTERM is killed after this bound, so cleanup never hangs
  child.once('exit', () => { clearTimeout(timer); resolve(); });
});
afterAll(async () => {
  const children = [...owned.values()];
  for (const child of children) try { child.kill('SIGTERM'); } catch { }
  await Promise.all(children.map((child) => exited(child, 5000)));
  for (const child of children) if (child.exitCode === null && child.signalCode === null) try { child.kill('SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|PLANT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' };
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs); // deadline: a hung deep command fails the test instead of holding the suite
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

function firstLine(child: ChildProcess, waitMs: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    let out = '';
    const timer = setTimeout(() => resolve(undefined), waitMs); // deadline: a hub that never says ready ends the test BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(out.split('\n')[0]!); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
}

async function startHub(home: string, confirm: string): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: { ...childEnv(home), DEEP_HUB_TEST_CONFIRM: confirm }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const line = await firstLine(child, 300_000);
  if (parse(line ?? '')?.ready !== true) {
    try { child.kill('SIGKILL'); } catch { }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${String(line).slice(0, 500)} ${err.slice(-1500)}`);
  }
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
    child.on('exit', () => { for (const w of [...this.wakers]) w(); });
    child.stdin!.on('error', () => undefined);
  }
  request(method: string, params: Line, timeoutMs = TIMEOUT): Promise<Line> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs); // deadline: a request deep mcp never answers fails the test instead of hanging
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

export interface Hub { home: string; project: string; mcp: Mcp; installed: Ran }

export async function hubWith(pkg: string): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI.slice(REPO.length)} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  if (!existsSync(join(REPO, 'target', 'debug', 'deep-hook'))) throw Error('BLOCKED: target/debug/deep-hook is missing; build it with `cargo build --locked -p deep-hook` first; this is not a pass');
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, join(tmp, 'confirm'));
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  own(child);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-5086-redraft-a', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const installed = await runProgram(NODE, [CLI, 'install', pkg], { cwd: project, env: childEnv(home), timeoutMs: TIMEOUT });
  return { home, project, mcp, installed };
}

export async function listedKinds(hub: Hub): Promise<Line[]> {
  const reply = await hub.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'list' } });
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return Array.isArray(value.kinds) ? value.kinds as Line[] : [];
}

export async function registeredParams(folder: string): Promise<Record<string, Line>> {
  const params: Record<string, Line> = {};
  const deep = new Proxy({}, {
    get: (_, name) => async (kind: string, descriptor: Line) => {
      if (name === 'registerJob') params[kind] = JSON.parse(JSON.stringify(descriptor.schema.params)) as Line;
    },
  });
  const loaded = await import(pathToFileURL(join(folder, 'index.ts')).href) as { default: (deep: unknown) => Promise<void> };
  await loaded.default(deep);
  return params;
}

function findInstalledJson(dir: string, depth: number): string[] {
  if (depth < 0 || !existsSync(dir)) return [];
  const found: string[] = [];
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.name === 'installed.json') found.push(path);
    else if (item.isDirectory() && item.name !== 'evidence' && item.name !== 'objects') found.push(...findInstalledJson(path, depth - 1));
  }
  return found;
}

export function installedFolder(hub: Hub, id: string): string | undefined {
  for (const file of findInstalledJson(join(hub.home, '.deepbuild'), 3)) {
    const entry = parse(readFileSync(file, 'utf8'))?.[id];
    if (isObject(entry) && typeof entry.folder === 'string') return entry.folder;
  }
  return undefined;
}

export function absentName(properties: Line): string {
  let name = 'grown';
  for (let n = 1; Object.hasOwn(properties, name); n += 1) name = `grown_${n}`;
  return name;
}

export function grownCopy(kind: string, name: string, field: Line): string {
  const dir = join(tempDir(), 'asset-tools');
  cpSync(ASSET_TOOLS, dir, { recursive: true, filter: (from) => !from.split('/').includes('node_modules') });
  renameSync(join(dir, 'index.ts'), join(dir, 'base.ts'));
  writeFileSync(join(dir, 'grow.json'), `${JSON.stringify({ kind, name, field })}\n`);
  writeFileSync(join(dir, 'index.ts'), [
    "import { readFileSync } from 'node:fs';",
    "import base from './base.ts';",
    '',
    "const grow: { kind: string; name: string; field: unknown } = JSON.parse(readFileSync(new URL('./grow.json', import.meta.url), 'utf8'));",
    '',
    'export default async function (deep: any): Promise<void> {',
    '  const registerJob = async (kind: string, d: any) => deep.registerJob(kind, kind !== grow.kind ? d : { ...d, schema: { ...d.schema, params: { ...d.schema.params, properties: { ...d.schema.params.properties, [grow.name]: grow.field } } } });',
    "  const wrapped = new Proxy(deep, { get: (target, key) => (key === 'registerJob' ? registerJob : typeof target[key] === 'function' ? target[key].bind(target) : target[key]) });",
    '  await base(wrapped);',
    '}',
    '',
  ].join('\n'));
  const manifest = JSON.parse(readFileSync(join(dir, 'deepbuild.json'), 'utf8')) as Line;
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}
