import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { chestGlb } from '../1911-redraft-4615/fixtures.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const UNWRAP = join(REPO, 'packages/jobs/unwrap');
const HERE = fileURLToPath(new URL('./', import.meta.url));
export const KIND = 'unwrap';
export const XATLAS = 'xatlas@1.0.0';
const STUB = 'planar-unwrap@1.0.0';
export const CHECK = 'unwrap.charts';
export const PARAMS = { uv: 'uv1', texel_density: 256, resolution: 1024 };

type Line = { [key: string]: any };
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh4595r-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
async function stop(pids: number[]): Promise<void> {
  for (const pid of pids) try { process.kill(pid, 'SIGTERM'); } catch {}
  const deadline = Date.now() + 5000;
  while (pids.some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of pids) { if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {} owned.delete(pid); }
}
afterAll(async () => {
  await stop([...owned]);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 30_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

interface Ran { code: number | null; stdout: string; stderr: string }
function deep(args: readonly string[], w: World): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: w.project, env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

interface Hub { pid: number; root: string }
async function startHub(home: string, env: Record<string, string>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { pid: child.pid!, root: join(home, '.deepbuild') };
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
  request(method: string, params: Line, timeoutMs = 300_000): Promise<Line> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-4595-redraft-4615', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

interface World { home: string; hub: Hub; mcp: Mcp; project: string; confirm: string }
export interface Outcome { isError: boolean; value: Line; text: string }
async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export interface ChestRun { install: Ran; tools: string[]; outcome: Outcome; stored: Record<string, boolean> }
export async function installAndUnwrapTheChestWithXatlas(plugin: string): Promise<ChestRun> {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: confirm });
  const mcp = await startMcp(home, project);
  const w: World = { home, hub, mcp, project, confirm };
  try {
    const install = await deep(['install', plugin], w);
    const listed = await deepJob(w, { op: 'list' });
    const tools = (((listed.value.kinds as Line[] | undefined)?.find((k) => k.kind === KIND)?.tools as Line[] | undefined) ?? []).map((t) => String(t.tool));
    const meshPath = join(project, 'chest.glb');
    writeFileSync(meshPath, chestGlb());
    const outcome = await deepJob(w, { op: 'run', kind: KIND, tool: XATLAS, params: JSON.stringify(PARAMS), inputs: [{ name: 'mesh', path: meshPath }] });
    const stored = Object.fromEntries(Object.entries((outcome.value.outputs ?? {}) as Line).map(([name, o]) => {
      const sha = String((o as Line)?.sha256);
      return [name, /^[0-9a-f]{64}$/.test(sha) && existsSync(join(hub.root, 'evidence', sha.slice(0, 2), sha.slice(2)))];
    }));
    return { install, tools, outcome, stored };
  } finally { await stop([mcp.child.pid, hub.pid].filter((p): p is number => typeof p === 'number')); }
}

const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
async function stubRun(): Promise<{ dir: string; entry: string }> {
  const tools: Line[] = [];
  const recorder = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (_kind: unknown, descriptor: Line) => { tools.push(descriptor); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(UNWRAP, 'index.ts')).href) as { default: (deep: unknown) => Promise<void> };
  await plugin.default(recorder);
  const run = tools.find((t) => t.tool === STUB)?.run as Line | undefined;
  if (typeof run?.dir !== 'string' || typeof run.entry !== 'string') throw Error(`BLOCKED: packages/jobs/unwrap registers no ${STUB} that runs as its own files`);
  return { dir: run.dir, entry: run.entry };
}

export async function unwrapCopyWhoseXatlasHalvesTheChestsUvs(): Promise<string> {
  const stub = await stubRun();
  const dir = join(tempDir(), 'unwrap-twin');
  cpSync(UNWRAP, dir, { recursive: true });
  renameSync(join(dir, 'index.ts'), join(dir, 'right.ts'));
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'twin', 'index.ts.fixture')));
  writeFileSync(join(dir, 'twin.json'), `${JSON.stringify({ kind: KIND, stub: STUB, tool: XATLAS, entry: 'deep-4595-redraft-twin.mjs' })}\n`);
  writeFileSync(join(dir, stub.dir, 'deep-4595-redraft-twin.mjs'), readFileSync(join(HERE, 'twin', 'twin.mjs.fixture')));
  writeFileSync(join(dir, stub.dir, 'deep-4595-redraft-twin.json'), `${JSON.stringify({ entry: stub.entry })}\n`);
  const manifest = JSON.parse(readFileSync(join(dir, 'deepbuild.json'), 'utf8')) as Line;
  manifest.job_tools = [...(manifest.job_tools as Line[]).filter((t) => t.tool !== XATLAS), { kind: KIND, tool: XATLAS }];
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export const PROOF_DIR = join(tmpdir(), 'deep-4595-redraft-4615-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
