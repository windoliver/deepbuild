import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { accessorBytes, unpackGlb, type Glb, type Json } from './gltf.ts';

export type { Json };
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const GAME_PLUGIN = join(REPO, 'packages/jobs/game');
const PLUGINS = [join(REPO, 'packages/jobs/asset-tools'), join(REPO, 'packages/jobs/engine'), join(REPO, 'packages/jobs/unwrap'), GAME_PLUGIN];
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #936.0d6d4a53',
  2: 'AC2 #936.032a9db4',
  3: 'AC3 #936.16dcd3db',
  4: 'AC4 #936.69c64043',
  5: 'AC5 #936.6083e883',
  6: 'AC6 #936.a3b54a3c',
} as const;
export const GAME = { kind: 'asset.game', tool: 'asset-game@1.2.0' } as const;
export const TOOLS = { remesh: 'deep-remesh@1.1.0', simplify: 'meshoptimizer@1.3.1', unwrap: 'xatlas@1.1.0', atlas: 'game-atlas@1.2.0' } as const;
export const CODES = [
  'budget.triangles', 'budget.lods', 'budget.texture', 'budget.bones', 'budget.influences',
  'materials_max', 'texel', 'uv_fill_min', 'hidden_max', 'islands_max',
  'ground', 'height', 'facing', 'lod.error', 'physics.agree',
  'capsule.fit', 'character.proportion', 'pivot', 'kit_part',
];

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
const parse = (text: string): Json | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Json) : undefined; } catch { return undefined; } };
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const made: string[] = [];
const owned = new Set<number>();
function own(child: ChildProcess): void {
  const pid = child.pid;
  if (!pid) return;
  owned.add(pid);
  child.once('exit', () => owned.delete(pid));
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
async function stop(pids: number[]): Promise<void> {
  for (const pid of pids) try { process.kill(pid, 'SIGTERM'); } catch {}
  const deadline = Date.now() + 5000;
  while (pids.some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of pids) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {}
}
afterAll(async () => {
  await stop([...owned]);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 30_000);
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh936b-')));
  made.push(dir);
  return dir;
}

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
  own(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Json | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start${env.DEEP_HUB_PLANT ? ` with DEEP_HUB_PLANT=${env.DEEP_HUB_PLANT}` : ''}: ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild') };
}

class Mcp {
  private lines: Json[] = [];
  private wakers = new Set<() => void>();
  private n = 0;
  constructor(readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) { const l = parse(buffer.slice(0, i)); if (l) this.lines.push(l); buffer = buffer.slice(i + 1); }
      for (const w of [...this.wakers]) w();
    });
    child.on('exit', () => { for (const w of [...this.wakers]) w(); });
    child.stdin!.on('error', () => undefined);
  }
  request(method: string, params: Json, timeoutMs = 2_400_000): Promise<Json> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs);
      const check = (): void => {
        const found = this.lines.find((l) => l.id === id);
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-936', version: '0' } }, 120_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

function deep(args: readonly string[], home: string, cwd: string, confirm: string): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm }), stdio: ['ignore', 'pipe', 'pipe'] });
    own(child);
    let out = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 600_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out: out.slice(-3000) }); });
  });
}

export interface World { home: string; hub: Hub; mcp: Mcp; project: string; tmp: string }
export interface Outcome { isError: boolean; value: Json; text: string }
async function deepJob(w: World, args: Json): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Json, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Json;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Json) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Json;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export async function withWorld<T>(body: (w: World) => Promise<T>, plant?: string): Promise<T> {
  if (!existsSync(join(GAME_PLUGIN, 'deepbuild.json'))) throw Error('packages/jobs/game is missing (no deepbuild.json there): no plug-in deepbuild/game registers the job kind asset.game, its tool asset-game@1.2.0, the output check asset.game or the atlas job');
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; run npm run build --workspaces first`);
  const tmp = tempDir();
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
    for (const folder of PLUGINS) {
      const ran = await deep(['install', folder], home, project, confirm);
      if (ran.code !== 0) throw Error(`deep install ${folder} didn't load it: exit ${ran.code}: ${ran.out}`);
    }
    const listed = await deepJob(w, { op: 'list' });
    const tools = ((listed.value.kinds as Json[] | undefined) ?? []).find((k) => k.kind === GAME.kind)?.tools as Json[] | undefined;
    if (!tools?.some((t) => t.tool === GAME.tool)) throw Error(`deep_job {op: list} lists no ${GAME.tool} for ${GAME.kind}: ${listed.text.slice(0, 1500)}`);
    return await body(w);
  } finally { await stop([mcp.child.pid, hub.pid].filter((p): p is number => typeof p === 'number')); }
}

let files = 0;
export interface Input { name: string; path: string }
export function input(w: World, name: string, bytes: Buffer): Input {
  const path = join(w.project, `${name}-${++files}.glb`);
  writeFileSync(path, bytes);
  return { name, path };
}

export interface Recipe { class: 'prop' | 'character'; prompt: string; height: number; budget: string; [field: string]: unknown }
export interface GameRun { status: string; value: Json; text: string; receipt: Json; reason: string; outputs: Record<string, string> }
export async function runGame(w: World, recipe: Recipe, inputs: Input[]): Promise<GameRun> {
  const o = await deepJob(w, { op: 'run', kind: GAME.kind, tool: GAME.tool, params: JSON.stringify(recipe), inputs });
  const outputs = Object.fromEntries(Object.entries((o.value.outputs ?? {}) as Json).map(([n, v]) => [n, String((v as Json)?.sha256 ?? '')]));
  return { status: String(o.value.status ?? (o.isError ? 'error' : '')), value: o.value, text: o.text, receipt: (o.value.receipt ?? {}) as Json, reason: String(o.value.reason ?? ''), outputs };
}
export const brief = (r: GameRun): string => `asset.game: status ${r.status}; reply ${r.text.slice(0, 2500)}`;

export function stored(w: World, sha: string): Buffer {
  const path = join(w.hub.root, 'evidence', sha.slice(0, 2), sha.slice(2));
  if (!/^[0-9a-f]{64}$/.test(sha) || !existsSync(path)) throw Error(`${sha} isn't in the hub's evidence store`);
  const bytes = readFileSync(path);
  if (sha256(bytes) !== sha) throw Error(`the stored ${sha} doesn't hash to its name`);
  return bytes;
}
export function setOf(w: World, r: GameRun): Json {
  return JSON.parse(stored(w, r.outputs.set ?? '').toString('utf8')) as Json;
}
export function assetOf(w: World, r: GameRun): Glb {
  return unpackGlb(stored(w, r.outputs.asset ?? ''));
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HUB_REFUSAL = /^\S+'s output fails \S+'s output check \S+ \(\w+: ([\s\S]*)\); nothing was kept, so no item can name it$/;
const findingsOf = (reason: string): string => reason.replace(HUB_REFUSAL, (_whole, findings: string) => findings);
export function finding(reason: string, code: string): string {
  const text = findingsOf(reason);
  const starts = CODES.flatMap((c) => [...text.matchAll(new RegExp(`(^|[\\n;]\\s*(?:-\\s*)?)${escape(c)}\\b(?![._])`, 'g'))].map((m) => ({ c, at: m.index! + m[1]!.length })))
    .sort((a, b) => a.at - b.at);
  const i = starts.findIndex((s) => s.c === code);
  return i < 0 ? '' : text.slice(starts[i]!.at, starts[i + 1]?.at ?? text.length);
}
export function numbersIn(text: string): number[] {
  return [...text.matchAll(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?(?:e-?\d+)?/g)].map((m) => Number(m[0].replace(/,/g, '')));
}
export const namesNear = (text: string, value: number, tolerance: number): boolean => numbersIn(text).some((n) => Math.abs(n - value) <= tolerance);

export const reading = (receipt: Json, name: string): number => (typeof receipt[name] === 'number' ? receipt[name] as number : NaN);

export function subtree(g: Glb, node: number): number[] {
  const kids = (g.json.nodes[node]?.children ?? []) as number[];
  return [node, ...kids.flatMap((k) => subtree(g, k))];
}
export const topNodes = (g: Glb): number[] => (g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) as number[];
export function lodNode(g: Glb, i: number): number {
  return topNodes(g).find((n) => String(g.json.nodes[n]?.name ?? '').endsWith(`_LOD${i}`)) ?? -1;
}
export function trianglesUnder(g: Glb, node: number): number {
  let n = 0;
  for (const k of subtree(g, node)) {
    const mesh = g.json.nodes[k]?.mesh;
    if (mesh === undefined) continue;
    for (const p of g.json.meshes[mesh].primitives as Json[]) n += (p.indices !== undefined ? g.json.accessors[p.indices].count : g.json.accessors[p.attributes.POSITION].count) / 3;
  }
  return n;
}
export function meshNodesUnder(g: Glb, node: number): number[] {
  return subtree(g, node).filter((k) => g.json.nodes[k]?.mesh !== undefined);
}
export function positionBytes(g: Glb, nodes: number[]): Buffer {
  const seen = new Set<number>();
  const out: Buffer[] = [];
  for (const k of nodes) for (const p of g.json.meshes[g.json.nodes[k].mesh].primitives as Json[]) {
    const a = p.attributes.POSITION as number;
    if (seen.has(a)) continue;
    seen.add(a);
    out.push(accessorBytes(g, a));
  }
  return Buffer.concat(out);
}

export type Quat = [number, number, number, number];
export function rotate(q: Quat, v: [number, number, number]): [number, number, number] {
  const [x, y, z, w] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}
export function rootOf(g: Glb): { rotation: Quat; translation: [number, number, number] } {
  const n = g.json.nodes[0] ?? {};
  return { rotation: (n.rotation ?? [0, 0, 0, 1]) as Quat, translation: (n.translation ?? [0, 0, 0]) as [number, number, number] };
}
export function placedRange(g: Glb, positions: number[], axis: 0 | 1 | 2): [number, number] {
  const { rotation, translation } = rootOf(g);
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    const p = rotate(rotation, [positions[i]!, positions[i + 1]!, positions[i + 2]!]);
    const v = p[axis] + translation[axis];
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
}
