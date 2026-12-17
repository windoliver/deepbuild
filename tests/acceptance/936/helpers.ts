import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { glbOf, type Json, type Model } from './gltf.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const GAME = join(REPO, 'packages/jobs/game');
const PLUGINS = [join(REPO, 'packages/jobs/asset-tools'), join(REPO, 'packages/jobs/engine'), join(REPO, 'packages/jobs/unwrap'), GAME];
export const TOOLS = {
  'asset.game': 'asset-game@1.0.0', atlas: 'game-atlas@1.0.0', remesh: 'deep-remesh@1.0.0', simplify: 'meshoptimizer@1.3.0', unwrap: 'planar-unwrap@1.0.0',
} as const;
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #936.0d6d4a53', 2: 'AC2 #936.032a9db4', 3: 'AC3 #936.16dcd3db', 4: 'AC4 #936.69c64043', 5: 'AC5 #936.6083e883', 6: 'AC6 #936.a3b54a3c',
} as const;

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown, n = 2000): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const parse = (text: string): Json | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Json) : undefined; } catch { return undefined; } };

const made: string[] = [];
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
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|GIT_)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

interface Hub { pid: number; socket: string; root: string }
async function startHub(home: string, env: Record<string, string>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Json | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild') };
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
  request(method: string, params: Json, timeoutMs = 2_400_000): Promise<Json> {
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-936', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { home: string; hub: Hub; mcp: Mcp; project: string; tmp: string }
async function deepJob(w: World, args: Json): Promise<{ isError: boolean; value: Json; text: string }> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Json, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Json;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Json) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Json;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}
function install(w: World, folder: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.on('close', (code) => (code === 0 ? resolve() : reject(Error(`deep install ${folder} exits ${code}: ${out.slice(-1500)}`))));
  });
}

export async function withWorld<T>(body: (w: World) => Promise<T>, plant?: string): Promise<T> {
  if (!existsSync(join(GAME, 'deepbuild.json'))) throw Error('packages/jobs/game is missing (no deepbuild.json there), so no plug-in registers asset.game, its tool asset-game@1.0.0, its check or the atlas job');
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dh936-')));
  made.push(tmp);
  const home = join(tmp, 'h');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: confirm, ...(plant ? { DEEP_HUB_PLANT: plant } : {}) });
  const mcp = await startMcp(home, project);
  const w: World = { home, hub, mcp, project, tmp };
  try {
    for (const folder of PLUGINS) await install(w, folder);
    const listed = await deepJob(w, { op: 'list' });
    const kinds = (listed.value.kinds ?? []) as Json[];
    for (const [kind, tool] of Object.entries(TOOLS)) {
      const tools = ((kinds.find((k) => k.kind === kind)?.tools ?? []) as Json[]).map((t) => String(t.tool));
      if (!tools.includes(tool)) throw Error(`deep_job lists ${kind} with the tools ${show(tools)}, not ${tool}`);
    }
    return await body(w);
  } finally { await stop([mcp.child.pid, hub.pid].filter((p): p is number => typeof p === 'number')); }
}

let files = 0;
export function fileOf(w: World, name: string, m: Model): { name: string; path: string; sha256: string; bytes: Buffer } {
  const bytes = glbOf(m);
  const path = join(w.project, `${name}-${++files}.glb`);
  writeFileSync(path, bytes);
  return { name, path, sha256: sha256(bytes), bytes };
}
export const asInput = (f: { name: string; path: string }, name = f.name) => ({ name, path: f.path });
export const CHARACTER_INPUTS = (f: { name: string; path: string }) => ['mesh', 'rigged', 'lod0'].map((name) => asInput(f, name));
export const CHARACTER_OVERRIDE = { uv_fill_min: 0, islands_max: 1000, hidden_max: 1, texel: [0, 1_000_000] };

export interface Recipe {
  class: 'prop' | 'character'; prompt: string; height: number; budget: string; images?: string[]; override?: Json; style?: string; pivot?: string; forward?: string; bake?: string; unwrap?: Json;
}
export interface Game { status: string; value: Json; text: string; receipt: Json; readings: Json; chain: Json[]; reason: string; outputs: Record<string, string> }
export async function runGame(w: World, recipe: Recipe, inputs: Json[]): Promise<Game> {
  const o = await deepJob(w, { op: 'run', kind: 'asset.game', tool: TOOLS['asset.game'], params: JSON.stringify(recipe), inputs });
  const receipt = (o.value.receipt ?? {}) as Json;
  const outputs = Object.fromEntries(Object.entries((o.value.outputs ?? {}) as Json).map(([n, x]) => [n, String((x as Json)?.sha256)]));
  return {
    status: String(o.value.status ?? (o.isError ? 'error' : '')), value: o.value, text: o.text, receipt, readings: (receipt.readings ?? {}) as Json,
    chain: Array.isArray(receipt.chain) ? (receipt.chain as Json[]) : [], reason: String(o.value.reason ?? ''), outputs,
  };
}
export const brief = (g: Game): string => `asset.game: status ${g.status}; reply ${g.text.slice(0, 3000)}`;

export function stored(w: World, sha: string): Buffer {
  const path = join(w.hub.root, 'evidence', sha.slice(0, 2), sha.slice(2));
  if (!/^[0-9a-f]{64}$/.test(sha) || !existsSync(path)) throw Error(`${sha} isn't in the hub's evidence store`);
  const bytes = readFileSync(path);
  if (sha256(bytes) !== sha) throw Error(`the stored file doesn't hash to ${sha}`);
  return bytes;
}

export function passed(g: Game): void {
  expect({ status: g.status, reason: g.reason }, brief(g)).toEqual({ status: 'done', reason: '' });
}
export function findingOf(g: Game, code: string): string {
  expect({ status: g.status, check: g.value.check, outcome: g.value.outcome }, brief(g)).toEqual({ status: 'failed', check: 'asset.game', outcome: 'failed' });
  const starts = (c: string) => new RegExp(`(^|[\\s;,(\\[-])${c.replace(/\./g, '\\.')}(?![\\w.])`);
  const at = g.reason.search(starts(code));
  expect(at, `the reason holds a finding starting with ${code}: ${g.reason.slice(0, 3000)}`).toBeGreaterThanOrEqual(0);
  const start = g.reason.indexOf(code, at);
  const lines = g.reason.split('\n');
  const line = lines.find((l) => new RegExp(`^[\\s*•-]*${code.replace(/\./g, '\\.')}(?![\\w.])`).test(l));
  return lines.length > 1 && line ? line : g.reason.slice(start);
}
export const numbersIn = (text: string): number[] => (text.replace(/(\d),(\d{3})/g, '$1$2').match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
export const namesNear = (text: string, value: number, within: number): boolean => numbersIn(text).some((n) => Math.abs(n - value) <= within);

export function reading(g: Game, name: string): number {
  const v = g.readings[name];
  expect(typeof v, `the receipt's reading ${name} is a number: ${show(g.readings)}`).toBe('number');
  return v as number;
}
export function setOf(w: World, g: Game): Json {
  return JSON.parse(stored(w, g.outputs.set ?? '').toString('utf8')) as Json;
}
export function chainHas(g: Game, kind: string, tool: string, input: RegExp): Json {
  const found = g.chain.find((j) => j.kind === kind && j.tool === tool && input.test(String(j.input)));
  expect(found, `the receipt's chain holds ${kind} on ${tool} for an input ${input}: ${show(g.chain)}`).toBeDefined();
  expect([String(found!.key), String(found!.sha256)].every((h) => /^[0-9a-f]{64}$/.test(h)), `${kind} carries its job key and output hash: ${show(found)}`).toBe(true);
  return found!;
}

export const PROOF_DIR = join(tmpdir(), 'deep-936-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
