import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, lstatSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packageDigest } from '@deepbuild/extension-host';
import { afterAll } from 'vitest';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const PLUGIN_ID = 'deepbuild/asset-tools';
export const TIMEOUT = 3_600_000;

const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh5086b-')));
  made.push(dir);
  return dir;
}
const owned = new Map<number, ChildProcess>();
const own = (child: ChildProcess): void => { if (child.pid) owned.set(child.pid, child); };
const stopped = (child: ChildProcess): Promise<void> => new Promise((resolve) => {
  if (child.exitCode !== null || child.signalCode !== null) return resolve();
  const timer = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 5000); // deadline: kills a child that ignores SIGTERM
  child.once('exit', () => { clearTimeout(timer); resolve(); });
  child.kill('SIGTERM');
});
afterAll(async () => {
  await Promise.all([...owned.values()].map(stopped));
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

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs); // deadline: bounds a build or install that never ends
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

let hookBuilt: Promise<string> | undefined;
async function deepHook(): Promise<string> {
  hookBuilt ??= runProgram(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '60', '--', join(REPO, 'scripts/lease'), 'cargo', 'build', '--locked', '-p', 'deep-hook'], {
    cwd: REPO,
    env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0', DEEP_LEASE_WAIT: '60' },
    timeoutMs: TIMEOUT,
  }).then((r) => (r.code === 0 ? '' : `BLOCKED: cargo build --locked -p deep-hook through scripts/throttle.mjs exits ${String(r.code)}: ${r.stderr.slice(-2000)}; this is not a pass`));
  return hookBuilt;
}

interface HubProcess { socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000); // deadline: bounds the wait for the hub's ready line
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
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
  request(method: string, params: Line, timeoutMs = 600_000): Promise<Line> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs); // deadline: bounds one MCP request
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

export interface Hub { home: string; project: string; root: string; mcp: Mcp; env: Record<string, string> }

export async function openHub(): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  const hook = await deepHook();
  if (hook) throw Error(hook);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const env = { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') };
  const hub = await startHub(home, env);
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home, env), stdio: ['pipe', 'pipe', 'ignore'] });
  own(child);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-5086', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return { home, project, root: hub.root, mcp, env };
}

export async function install(hub: Hub, folder: string): Promise<void> {
  const ran = await runProgram(NODE, [CLI, 'install', folder], { cwd: hub.project, env: childEnv(hub.home, hub.env), timeoutMs: 1_800_000 });
  if (ran.code !== 0) throw Error(`BLOCKED: deep install ${folder} didn't load it: ${shown(ran)}`);
}

export async function listedKinds(hub: Hub): Promise<Line[]> {
  const reply = await hub.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'list' } });
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  if (reply.error || result.isError === true || !Array.isArray(value.kinds)) throw Error(`deep_job {op: list} gave no kinds: ${show(reply.error ?? value)}`);
  return value.kinds as Line[];
}

function findFiles(dir: string, name: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (lstatSync(path).isDirectory()) found.push(...findFiles(path, name));
    else if (entry === name) found.push(path);
  }
  return found;
}

export function installedFolder(hub: Hub, id = PLUGIN_ID): string {
  for (const file of findFiles(hub.root, 'installed.json')) {
    const folder = parse(readFileSync(file, 'utf8'))?.[id]?.folder;
    if (typeof folder === 'string' && existsSync(join(folder, 'index.ts'))) return folder;
  }
  throw Error(`BLOCKED: no installed.json under ${hub.root} names ${id}'s installed folder`);
}

export async function registeredParams(folder: string, kind: string): Promise<Line> {
  const mod = (await import(`${pathToFileURL(join(folder, 'index.ts')).href}?read=${randomBytes(4).toString('hex')}`)) as { default: (deep: unknown) => Promise<void> };
  const params: Line[] = [];
  const deep = new Proxy({}, { get: (_target, name) => async (...args: unknown[]) => { if (name === 'registerJob' && args[0] === kind) params.push(structuredClone((args[1] as Line).schema.params)); } });
  await mod.default(deep);
  if (params.length !== 1) throw Error(`BLOCKED: ${folder}/index.ts registered ${kind} ${params.length} times, not once`);
  return params[0]!;
}

export function grownCopy(field: string, kind: string): string {
  const folder = join(tempDir(), 'asset-tools');
  cpSync(PLUGIN, folder, { recursive: true });
  const index = join(folder, 'index.ts');
  const source = readFileSync(index, 'utf8');
  const head = /export default async function\s*\(\s*deep/;
  if (!head.test(source)) throw Error(`BLOCKED: ${PLUGIN}/index.ts has no \`export default async function (deep\` to wrap`);
  const wrapped = `${source.replace(head, 'async function registerAll(deep')}
export default async function (deep: any): Promise<void> {
  const grown = new Proxy(deep, {
    get: (target: any, name: string | symbol) => {
      if (name !== 'registerJob') { const value = target[name]; return typeof value === 'function' ? value.bind(target) : value; }
      return (k: string, d: any) => {
        if (k === ${JSON.stringify(kind)}) {
          if (${JSON.stringify(field)} in d.schema.params.properties) throw Error('the field is already there');
          d.schema.params.properties[${JSON.stringify(field)}] = { type: 'integer', minimum: 0 };
        }
        return target.registerJob(k, d);
      };
    },
  });
  await registerAll(grown);
}
`;
  writeFileSync(index, wrapped);
  const manifest = join(folder, 'deepbuild.json');
  writeFileSync(manifest, `${JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')), digest: packageDigest(folder) }, null, 2)}\n`);
  return folder;
}

export const freshField = (): string => `gained_${randomBytes(4).toString('hex')}`;

export function at(schema: Line, path: string): Line | undefined {
  let node: unknown = schema;
  for (const part of path.split('.')) node = isObject(node) && isObject(node.properties) ? node.properties[part] : undefined;
  return isObject(node) ? node : undefined;
}

export const typeOf = (node: Line | undefined): unknown => node?.type ?? (Array.isArray(node?.enum) ? 'enum' : undefined);

export function navigateOf(kinds: Line[]): Line {
  const nav = kinds.find((k) => k.kind === 'navigate');
  if (!nav) throw Error(`deep_job {op: list} lists no navigate kind; it lists ${kinds.map((k) => String(k.kind)).join(', ') || 'none'}`);
  return nav;
}
