import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { arch } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { REPO, sha256 } from './helpers.ts';
import { treeOf, type Tree } from './formula.ts';

type Json = Record<string, any>;
export type JobPlant = 'feet_as_metres' | 'absolute_f32' | 'pcd_rgb_as_float' | 'tiles3d_copies_geometric_error' | 'simplifier_reports_half';
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const NODE = process.execPath;
const PACKAGES = [join(REPO, 'packages', 'jobs', 'engine'), join(REPO, 'packages', 'jobs', 'import')];
const PATIENCE_S = 3300;
export const PLANT_ENV = 'DEEP_199_PLANT';

const made: string[] = [];
const started: { child: ChildProcess; ended: Promise<unknown> }[] = [];
function owned(child: ChildProcess): ChildProcess {
  started.push({ child, ended: new Promise((resolve) => { child.once('exit', resolve); child.once('error', resolve); }) });
  return child;
}
afterAll(async () => {
  for (const { child, ended } of started.splice(0).reverse()) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await ended;
  }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([k]) => !/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|GIT_)/.test(k) && k !== 'NODE_OPTIONS' && k !== 'NODE_EXTRA_CA_CERTS');
  return { ...Object.fromEntries(kept), HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
const parsed = (text: string): Json | undefined => { try { return JSON.parse(text) as Json; } catch { return undefined; } };
const cut = (v: unknown, n = 1800): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

export interface World { home: string; tmp: string; project: string; store: string; confirm: string; replies: Interface; mcp: ChildProcess; asked: number; waiting: Map<number, (line: Json) => void> }

async function startHub(home: string, confirm: string): Promise<void> {
  const child = owned(spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm }), stdio: ['ignore', 'pipe', 'pipe'] }));
  let said = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { said = (said + d).slice(-3000); });
  const first = await new Promise<string>((resolve) => { createInterface({ input: child.stdout! }).once('line', resolve); child.once('exit', () => resolve('')); child.once('error', (e) => resolve(e.message)); });
  if (parsed(first)?.['ready'] !== true) throw Error(`the hub didn't start: ${first.slice(0, 500)} ${said}`);
}
function request(w: World, method: string, params: Json): Promise<Json> {
  const id = ++w.asked;
  return new Promise((resolve, reject) => {
    const gone = (): void => reject(Error(`deep mcp exited before it answered ${method}`));
    w.mcp.once('exit', gone);
    w.waiting.set(id, (line) => { w.mcp.off('exit', gone); resolve(line); });
    w.mcp.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}
async function deep(w: World, args: string[]): Promise<void> {
  const child = owned(spawn(NODE, [CLI, ...args], { cwd: w.project, env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), stdio: ['ignore', 'pipe', 'pipe'] }));
  let said = '';
  for (const s of [child.stdout!, child.stderr!]) s.setEncoding('utf8').on('data', (d: string) => { said += d; });
  const code = await new Promise((resolve) => { child.once('close', resolve); });
  if (code !== 0) throw Error(`deep ${args.join(' ')} exited ${String(code)}: ${said.slice(-2000)}`);
}
async function deepJob(w: World, args: Json): Promise<Json> {
  const reply = await request(w, 'tools/call', { name: 'deep_job', arguments: args });
  const result = (reply['result'] ?? {}) as Json;
  const text = Array.isArray(result['content']) ? String((result['content'] as Json[]).find((c) => c['type'] === 'text')?.['text'] ?? '') : '';
  return (result['structuredContent'] ?? parsed(text) ?? { error: reply['error'] ?? text }) as Json;
}
function control(w: World, method: string, params: Json): Promise<Json> {
  const root = join(w.home, '.deepbuild');
  const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(root, 'hub.sock'));
    let buffer = '';
    let step = 0;
    // deadline: a hub that never answers the control call fails the test instead of hanging it
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`the hub gave no answer to ${method} within 120 s`)); }, 120_000);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parsed(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line['id'] === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
}
async function allow(w: World, handle: string): Promise<void> {
  const events: Json[] = [];
  for (let from = 0; ;) {
    const page = ((await control(w, 'events.read', { after: from, limit: 1000 }))['result']?.['events'] ?? []) as Json[];
    events.push(...page);
    if (page.length < 1000) break;
    from = Number(page[page.length - 1]!['log_pos']);
  }
  const ask = events.find((e) => e['kind'] === 'ask.created' && `ask:${String(e['id'])}` === handle);
  const data = (typeof ask?.['data'] === 'string' ? parsed(ask['data']) : ask?.['data']) ?? {};
  const option = (data['options'] as Json[] | undefined)?.find((o) => o['decision'] === 'allow')?.['id'];
  if (typeof option !== 'string') throw Error(`${handle} has no option whose decision is allow: ${cut(data)}`);
  await deep(w, ['inbox', 'answer', handle, option]);
}

export async function openWorld(): Promise<World> {
  const tmp = realpathSync(mkdtempSync('/tmp/dh199-'));
  made.push(tmp);
  const [home, project, confirm] = [join(tmp, 'h'), join(tmp, 'proj'), join(tmp, 'confirm')];
  mkdirSync(join(home, '.codex'), { recursive: true });
  mkdirSync(project);
  writeFileSync(confirm, 'confirmed\n');
  writeFileSync(join(home, '.codex', 'config.toml'), `[mcp_servers.deep]\ntool_timeout_sec = ${PATIENCE_S}\n`);
  await startHub(home, confirm);
  const mcp = owned(spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home, { CODEX_HOME: join(home, '.codex') }), stdio: ['pipe', 'pipe', 'ignore'] }));
  const w: World = { home, tmp, project, confirm, mcp, store: join(home, '.deepbuild', 'evidence'), replies: createInterface({ input: mcp.stdout! }), asked: 0, waiting: new Map() };
  w.replies.on('line', (l) => { const line = parsed(l); const waiter = w.waiting.get(line?.['id'] as number); if (line && waiter) { w.waiting.delete(line['id'] as number); waiter(line); } });
  const init = await request(w, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-acceptance-199', version: '0' } });
  if (!init['result']) throw Error(`deep mcp refused initialize: ${cut(init)}`);
  mcp.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`);
  for (const folder of PACKAGES) await deep(w, ['install', folder]);
  return w;
}

export async function toolOf(w: World, kind: string, named: RegExp): Promise<string> {
  const listed = await deepJob(w, { op: 'list' });
  const tools = (((listed['kinds'] ?? []) as Json[]).find((k) => k['kind'] === kind)?.['tools'] ?? []) as Json[];
  const found = tools.map((t) => String(t['tool'])).filter((t) => named.test(t));
  expect(found.length, `deep_job lists one ${kind} tool named like ${String(named)}: ${cut(tools.map((t) => t['tool']))}`).toBe(1);
  return found[0]!;
}

async function registered(kind: string, tool: string): Promise<{ folder: string; descriptor: Json }> {
  for (const folder of PACKAGES) {
    const tools: { kind: string; descriptor: Json }[] = [];
    const api = new Proxy({}, {
      get: (_target, name) => {
        if (name === 'then') return undefined;
        if (name === 'registerJobTool') return async (k: unknown, descriptor: unknown) => { tools.push({ kind: String(k), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Json }); };
        return async () => undefined;
      },
    });
    const plugin = await import(pathToFileURL(join(folder, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
    await plugin.default?.(api);
    const right = tools.find((t) => t.kind === kind && t.descriptor['tool'] === tool);
    if (right) return { folder, descriptor: right.descriptor };
  }
  throw Error(`neither packages/jobs/engine nor packages/jobs/import registers ${tool} for ${kind}`);
}

export async function plantTool(w: World, kind: string, tool: string, plant: JobPlant): Promise<string> {
  const { folder: source, descriptor } = await registered(kind, tool);
  const runs = descriptor['run'] as { dir: string; entry: string } | undefined;
  if (typeof runs?.dir !== 'string' || typeof runs.entry !== 'string') throw Error(`${tool} doesn't run as its own files (run {dir, entry}): ${cut(runs)}`);
  const planted = `${plant.replaceAll('_', '-')}@1.0.0`;
  const dir = join(w.tmp, `planted-${plant}`);
  const folder = join(dir, runs.dir);
  if (existsSync(dir)) return planted;
  mkdirSync(dir);
  cpSync(join(source, runs.dir), folder, { recursive: true });
  const fixture = (name: string): Buffer => readFileSync(join(import.meta.dirname, 'plant', name));
  writeFileSync(join(folder, 'deep-199-plant.mjs'), fixture('env.mjs.fixture'));
  writeFileSync(join(folder, 'deep-199-plan.json'), JSON.stringify({ entry: runs.entry, plant }));
  writeFileSync(join(dir, 'index.ts'), fixture('index.ts.fixture'));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify({ kind, descriptor: { ...descriptor, tool: planted, run: { ...runs, entry: 'deep-199-plant.mjs' } } }));
  const manifest = (digest: string): string => `${JSON.stringify({ id: `test/${plant.replaceAll('_', '-')}`, version: '1.0.0', digest, job_tools: [{ kind, tool: planted }], requires: { preview: ['deep.registerJobTool'] } }, null, 2)}\n`;
  writeFileSync(join(dir, 'deepbuild.json'), manifest('d1:0'));
  writeFileSync(join(dir, 'deepbuild.json'), manifest(packageDigest(dir)));
  await deep(w, ['install', dir]);
  return planted;
}

export type Input = { name: string; path: string } | { name: string; sha256: string };
export interface JobRun { status: string; check: string; reason: string; ask: string | null; outputs: Record<string, string>; receipt: Json; reply: Json; said: string }
export async function runJob(w: World, kind: string, tool: string, params: Json, inputs: Input[]): Promise<JobRun> {
  const args = { op: 'run', kind, tool, params: JSON.stringify(params), inputs };
  let reply = await deepJob(w, args);
  if (reply['status'] === 'held' && typeof reply['ask'] === 'string') {
    await allow(w, reply['ask']);
    reply = await deepJob(w, args);
  }
  return {
    reply, status: String(reply['status'] ?? 'error'), check: String(reply['check'] ?? ''), reason: String(reply['reason'] ?? ''), ask: typeof reply['ask'] === 'string' ? reply['ask'] : null,
    receipt: (reply['receipt'] ?? {}) as Json, said: cut(reply),
    outputs: Object.fromEntries(Object.entries((reply['outputs'] ?? {}) as Json).map(([n, o]) => [n, String((o as Json)?.['sha256'])])),
  };
}
export const platform = (): string => `${process.platform} ${arch()}`;
export const lacksTool = (r: JobRun): boolean => r.status === 'BLOCKED' && r.ask !== null;

export function storedBytes(w: World, sha: string, what: string): Buffer {
  const file = join(w.store, sha.slice(0, 2), sha.slice(2));
  if (!/^[0-9a-f]{64}$/.test(sha) || !existsSync(file)) return expect.fail(`${what} (${sha}) isn't in the hub's evidence store`);
  const bytes = readFileSync(file);
  expect(sha256(bytes), `${what} hashes to its name`).toBe(sha);
  return bytes;
}
export interface Built { sha: string; path: string; tree: Tree; run: JobRun }
export function builtTree(w: World, run: JobRun, what: string): Built {
  expect(run.status, `${what}: ${run.said}`).toBe('done');
  const sha = run.outputs['tree'] ?? '';
  return { sha, path: join(w.store, sha.slice(0, 2), sha.slice(2)), tree: treeOf(storedBytes(w, sha, `${what}'s tree`).toString('utf8'), `${what}'s tree`), run };
}
export function writeInput(w: World, name: string, bytes: Buffer | string): string {
  const path = join(w.project, name);
  writeFileSync(path, bytes);
  return path;
}
