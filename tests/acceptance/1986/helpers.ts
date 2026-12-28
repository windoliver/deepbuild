import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore, type License } from '../../../packages/evidence/src/index.ts';
import { baseColorImage } from './glb.ts';
import { decodePng, firstDifference, isPng, type Pixels } from './images.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('./', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const PRIVATE_RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #1986.9d8f0f55';
export const AC2 = 'AC2 #1986.67d33593';
export const DECODE_TOOL = 'gltf-decode@1.0.0';
export const MESH_TOOL = 'mesh-import@5.3.0';
export const FBX_TOOL = 'fbx-convert@2020.3.7';

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1986-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

function firstLine(child: ChildProcess, waitMs: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    let out = '';
    const timer = setTimeout(() => resolve(undefined), waitMs);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(out.split('\n')[0]!); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
}

interface HubProcess { pid: number; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const line = await firstLine(child, 300_000);
  if (parse(line ?? '')?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${String(line).slice(0, 500)} ${err.slice(-1500)}`);
  }
  return { pid: child.pid!, child };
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

export interface World { tmp: string; home: string; project: string; mcp: Mcp; evidence: string; runner: PrivateRunner; sources: Record<string, string> }
export interface Source { name: string; bytes: Uint8Array; license: License }

async function seedYourFiles(home: string, files: Source[]): Promise<Record<string, string>> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const you = store.connect({ role: 'you', via: 'drop' });
  const shas: Record<string, string> = {};
  for (const f of files) {
    const put = await you.put({ bytes: f.bytes, kind: 'file', source: f.name, redaction: 'unknown', license: f.license });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your source file ${f.name}: ${put.reason}`);
    shas[f.name] = put.evidence.sha256;
  }
  return shas;
}


export interface PrivateRunner { url: string; pid: number; held: string[] }
export type RunnerKind = 'private' | 'planted';

async function startRunner(kind: RunnerKind): Promise<PrivateRunner> {
  if (!existsSync(join(PRIVATE_RUNNER, 'serve.mjs'))) throw Error(`BLOCKED: no private runner at ${PRIVATE_RUNNER.replace(homedir(), '~')} (serve.mjs is missing); this is not a pass`);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|PORT$)/.test(key)) env[key] = value;
  const [script, cwd] = kind === 'private' ? [join(PRIVATE_RUNNER, 'serve.mjs'), PRIVATE_RUNNER] : [join(HERE, 'planted-runner.ts'), HERE];
  const child = spawn(NODE, [script], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.add(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-4000)));
  const line = await firstLine(child, 60_000);
  const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(line ?? '')?.[1];
  if (!url) throw Error(`BLOCKED: the ${kind} runner didn't start: it printed ${JSON.stringify(line)} ${err}`);
  const report = (await (await fetch(`${url}/report`)).json()) as Line;
  return { url, pid: child.pid!, held: Array.isArray(report.capabilities) ? report.capabilities.map(String) : [] };
}

export async function openWorld(files: Source[], kind: RunnerKind): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  const hook = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook');
  if (!existsSync(hook)) throw Error(`BLOCKED: ${hook} is missing; build it with \`cargo build --locked -p deep-hook\` first; this is not a pass`);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const sources = await seedYourFiles(home, files);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1986', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const env = childEnv(home);
  const assetTools = await runProgram(NODE, [CLI, 'install', ASSET_TOOLS], { cwd: project, env, timeoutMs: 1_800_000 });
  expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
  const runner = await startRunner(kind);
  const pluginDir = join(tmp, `${kind}-runner-plugin`);
  const wrote = await runProgram(NODE, [join(PRIVATE_RUNNER, 'plugin.mjs'), runner.url, pluginDir], { cwd: PRIVATE_RUNNER, env, timeoutMs: 120_000 });
  expect(wrote.code, `the private runner's plugin.mjs writes a plug-in joining the ${kind} runner: ${shown(wrote)}`).toBe(0);
  const joined = wrote.stdout.trim().split(/\s+/).filter(Boolean);
  runner.held = runner.held.filter((t) => joined.includes(t));
  const installed = await runProgram(NODE, [CLI, 'install', pluginDir], { cwd: project, env, timeoutMs: 1_800_000 });
  expect(installed.code, `deep install of the plug-in joining ${joined.join(' ')} to convert at the ${kind} runner loads it: ${shown(installed)}`).toBe(0);
  const w: World = { tmp, home, project, mcp, evidence: join(home, '.deepbuild', 'evidence'), runner, sources };
  const kinds = await deepJob(w, { op: 'list' });
  const convert = Array.isArray(kinds.value.kinds) ? (kinds.value.kinds as Line[]).find((k) => k.kind === 'convert') : undefined;
  expect(convert?.plugin, `deep_job lists the job kind convert from deepbuild/asset-tools: ${kinds.text.slice(0, 900)}`).toBe('deepbuild/asset-tools');
  return w;
}

export interface Outcome { isError: boolean; value: Line; text: string }
export async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export const convertIn = (w: World, tool: string, from: string, file: string, side: Record<string, string>): Promise<Outcome> =>
  deepJob(w, {
    op: 'run', kind: 'convert', tool,
    params: JSON.stringify({ from, to: 'glb', side: Object.keys(side) }),
    inputs: [{ name: 'file', sha256: w.sources[file]! }, ...Object.values(side).map((name) => ({ name: 'side', sha256: w.sources[name]! }))],
  });

export function output(o: Outcome, name: string): Line {
  const out = isObject(o.value.outputs) ? o.value.outputs[name] : undefined;
  return isObject(out) ? out : {};
}
export function stored(w: World, sha: unknown): Buffer | null {
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

export function heldOrBlocked(w: World, tool: string): void {
  if (!w.runner.held.includes(tool)) throw Error(`BLOCKED: the runner at ${w.runner.url}, joined by the private runner at ${PRIVATE_RUNNER.replace(homedir(), '~')}, doesn't hold ${tool} (it holds ${w.runner.held.join(', ') || 'nothing'}); this is not a pass`);
}

export function doneMesh(w: World, ran: Outcome, what: string): Buffer {
  expect(ran.value.status, `the convert of ${what} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
  const mesh = output(ran, 'mesh');
  const glb = stored(w, mesh.sha256);
  expect(glb && sha256(glb), `the evidence store holds the working copy under outputs.mesh.sha256 (${show(ran.value.outputs)})`).toBe(mesh.sha256);
  return glb!;
}

export function failedNaming(ran: Outcome, what: string, names: string[]): void {
  expect(ran.value.status, `the planted convert of ${what} fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
  const reason = String(ran.value.reason ?? '');
  expect(names.some((n) => reason.includes(n)), `the failure names the image, as ${names.join(' or ')}: ${reason}`).toBe(true);
  expect(output(ran, 'mesh').sha256, `the failed convert answers no mesh: ${show(ran.value.outputs)}`).toBeUndefined();
}

export function expectBaseColorPngEqual(glb: Buffer, want: Pixels, what: string): void {
  const map = baseColorImage(glb);
  expect(isPng(map.bytes), `the working copy's base color map (image ${map.image}, ${map.mimeType || 'no mimeType'}) is a PNG`).toBe(true);
  const got = decodePng(map.bytes);
  expect(firstDifference(got, want), `the working copy's base color map equals ${what} pixel for pixel (${want.width} × ${want.height}, ${want.depth}-bit)`).toBeUndefined();
}

export function expectDeliveredAsItCame(w: World, files: Source[], names: string[]): void {
  for (const name of names) {
    const delivered = files.find((f) => f.name === name)!;
    expect(stored(w, w.sources[name])?.equals(Buffer.from(delivered.bytes)), `the evidence store still holds the delivered ${name} byte for byte`).toBe(true);
  }
}
