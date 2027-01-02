import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { readGlb, type Gltf, type Line } from './judge.ts';

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const VENDOR = fileURLToPath(new URL('./vendor/', import.meta.url));
export const USD_BREPS = join(VENDOR, 'usd-brep-c9c5979f04', 'TestFiles', 'occt_breps');
export const OCCT_DATA = join(VENDOR, 'occt-b8f597c677', 'data');
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;
export const OCCT = 'occt@8.0.1';
export const USD = 'usd-brep@1.0.0';
export const TOOLS = [OCCT, USD] as const;
export const INSTALL_ASK = `BLOCKED: no tessellate tool ran. Install the tool packages that register ${OCCT} (Open CASCADE through its OCP wheels) and ${USD} with deep.registerJobTool, and name their package folders in DEEP_470_TOOLS, separated by ':'; this is not a pass`;

const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function ok(failure: string | string[], what: string): void {
  expect(Array.isArray(failure) ? failure.join('\n') : failure, what).toBe('');
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh470o-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
const exited = new Map<number, Promise<void>>();
function own(child: ChildProcess): void {
  if (!child.pid) return;
  owned.add(child.pid);
  exited.set(child.pid, new Promise<void>((resolve) => { if (child.exitCode !== null || child.signalCode !== null) resolve(); else child.once('exit', () => resolve()); }));
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {  }
  let bound: NodeJS.Timeout | undefined;
  await Promise.race([
    Promise.all([...owned].map((pid) => exited.get(pid))),
    new Promise<void>((resolve) => {
      // deadline: stop waiting after 5 s for a child that ignores SIGTERM, then SIGKILL it below
      bound = setTimeout(resolve, 5000);
    }),
  ]);
  clearTimeout(bound);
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
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? TIMEOUT); // deadline: a hung program is killed and its run fails
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

interface HubProcess { socket: string; root: string }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000); // deadline: a hub with no ready line in 5 min reads BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild') };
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
      // deadline: a request deep mcp never answers fails instead of hanging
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

export interface World { tmp: string; home: string; project: string; hub: HubProcess; mcp: Mcp }

async function openWorld(): Promise<World | string> {
  if (!existsSync(CLI)) return `BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`;
  if (!existsSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook'))) return 'BLOCKED: target/debug/deep-hook is missing; build it with `cargo build --locked -p deep-hook` through scripts/throttle.mjs build first; this is not a pass';
  const packages = (process.env.DEEP_470_TOOLS ?? '').split(':').filter(Boolean);
  if (!packages.length) return INSTALL_ASK;
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  let w: World;
  try {
    const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
    const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child);
    const mcp = new Mcp(child);
    const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-470-oracle', version: '0' } }, 300_000);
    if (!init.result) return `BLOCKED: deep mcp refused initialize: ${show(init)}`;
    mcp.notify('notifications/initialized');
    w = { tmp, home, project, hub, mcp };
  } catch (e) { return `${message(e).startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${message(e).split('\n')[0]}; this is not a pass`; }
  for (const folder of [PLUGIN, ...packages]) {
    const ran = await runProgram(NODE, [CLI, 'install', folder], { cwd: project, env: childEnv(home), timeoutMs: 1_800_000 });
    if (ran.code !== 0) return `BLOCKED: deep install ${folder} was refused: ${shown(ran)}; this is not a pass`;
  }
  return w;
}

let opened: Promise<World | string> | undefined;
export async function hub(): Promise<World> {
  opened ??= openWorld();
  const w = await opened;
  ok(typeof w === 'string' ? w : '', 'a hub runs with packages/jobs/asset-tools and the tool packages of DEEP_470_TOOLS installed');
  return w as World;
}

export interface Outcome { value: Line; text: string }
export async function tessellate(w: World, tool: string, file: string, params: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'run', kind: 'tessellate', tool, params: JSON.stringify(params), inputs: [{ name: 'file', sha256: null, path: file }] } });
  if (reply.error) return { value: { status: 'error', error: reply.error }, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { value, text: text || JSON.stringify(value) };
}

export function stored(w: World, sha: unknown): Buffer | null {
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.home, '.deepbuild', 'evidence', sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

export function storedMeshes(w: World): number {
  const root = join(w.home, '.deepbuild', 'evidence');
  if (!existsSync(root)) return 0;
  let n = 0;
  for (const d of readdirSync(root)) for (const f of readdirSync(join(root, d))) if (readFileSync(join(root, d, f)).subarray(0, 4).toString('latin1') === 'glTF') n += 1;
  return n;
}

export interface Done { mesh: Gltf; report: Line; value: Line }
export async function done(w: World, tool: string, file: string, params: Line): Promise<Done> {
  const o = await tessellate(w, tool, file, params);
  if (o.value.status === 'BLOCKED') throw Error(`${INSTALL_ASK}. The hub answered: ${o.text.slice(0, 600)}`);
  expect(o.value.status, `${tool} tessellates ${file}: ${o.text.slice(0, 1500)}`).toBe('done');
  const mesh = stored(w, o.value.outputs?.mesh?.sha256);
  const report = stored(w, o.value.outputs?.report?.sha256);
  expect(mesh && report ? '' : `the mesh or report of ${file} through ${tool} isn't in the evidence store: ${o.text.slice(0, 800)}`, 'the outputs are stored by hash').toBe('');
  return { mesh: readGlb(mesh!), report: JSON.parse(report!.toString('utf8')) as Line, value: o.value };
}

export const PROOF_DIR = join(tmpdir(), 'deep-470-oracle-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}

export const onMac = (): string => (process.platform === 'darwin' ? '' : `BLOCKED: this file's criteria read macOS output; run it on the reference Mac (this is ${process.platform}-${process.arch}); this is not a pass`);

