import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import { afterAll } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { registeredTool } from '../1914/helpers.ts';
import { REPO, sha256, tilde } from '../526/gpu/helpers.ts';
import { ENGINE, paramsOf, type Asked, type Json, type Plant } from './tool.ts';

const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const NODE = process.execPath;
export const TOOL = 'meshoptimizer@1.3.1';
const KIND = 'simplify';
const PATIENCE_S = 1200;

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

export interface World { home: string; tmp: string; project: string; confirm: string; replies: Interface; mcp: ChildProcess; asked: number; waiting: Map<number, (line: Json) => void> }

async function startHub(home: string, confirm: string): Promise<void> {
  const child = owned(spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm }), stdio: ['ignore', 'pipe', 'pipe'] }));
  let said = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { said = (said + d).slice(-3000); });
  const first = await new Promise<string>((resolve) => { createInterface({ input: child.stdout! }).once('line', resolve); child.once('exit', () => resolve('')); child.once('error', (e) => resolve(e.message)); });
  if (parsed(first)?.['ready'] !== true) throw Error(`BLOCKED: the hub didn't start: ${tilde(first)} ${tilde(said)}`);
}

function request(w: World, method: string, params: Json): Promise<Json> {
  const id = ++w.asked;
  return new Promise((resolve, reject) => {
    const gone = (): void => reject(Error(`BLOCKED: deep mcp exited before it answered ${method}`));
    w.mcp.once('exit', gone);
    w.waiting.set(id, (line) => { w.mcp.off('exit', gone); resolve(line); });
    w.mcp.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}

async function install(w: World, folder: string): Promise<void> {
  const child = owned(spawn(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), stdio: ['ignore', 'pipe', 'pipe'] }));
  let said = '';
  for (const s of [child.stdout!, child.stderr!]) s.setEncoding('utf8').on('data', (d: string) => { said += d; });
  const code = await new Promise((resolve) => { child.once('close', resolve); });
  if (code !== 0) throw Error(`deep install ${tilde(folder)} exited ${String(code)}: ${tilde(said.slice(-2000))}`);
}

async function deepJob(w: World, args: Json): Promise<Json> {
  const reply = await request(w, 'tools/call', { name: 'deep_job', arguments: args });
  const result = (reply['result'] ?? {}) as Json;
  const text = Array.isArray(result['content']) ? String((result['content'] as Json[]).find((c) => c['type'] === 'text')?.['text'] ?? '') : '';
  return (result['structuredContent'] ?? parsed(text) ?? { error: reply['error'] ?? text }) as Json;
}

export async function openWorld(): Promise<World> {
  const tmp = realpathSync(mkdtempSync('/tmp/dh289-'));
  made.push(tmp);
  const [home, project, confirm] = [join(tmp, 'h'), join(tmp, 'proj'), join(tmp, 'confirm')];
  mkdirSync(join(home, '.codex'), { recursive: true });
  mkdirSync(project);
  writeFileSync(confirm, 'confirmed\n');
  writeFileSync(join(home, '.codex', 'config.toml'), `[mcp_servers.deep]\ntool_timeout_sec = ${PATIENCE_S}\n`);
  await startHub(home, confirm);
  const mcp = owned(spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home, { CODEX_HOME: join(home, '.codex') }), stdio: ['pipe', 'pipe', 'ignore'] }));
  const w: World = { home, tmp, project, confirm, mcp, replies: createInterface({ input: mcp.stdout! }), asked: 0, waiting: new Map() };
  w.replies.on('line', (l) => { const line = parsed(l); const waiter = w.waiting.get(line?.['id'] as number); if (line && waiter) { w.waiting.delete(line['id'] as number); waiter(line); } });
  const init = await request(w, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-acceptance-289', version: '0' } });
  if (!init['result']) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
  mcp.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`);
  await install(w, ENGINE);
  return w;
}

export async function plantTool(w: World, plant: Plant): Promise<string> {
  const right = await registeredTool(ENGINE, KIND, TOOL);
  const runs = right['run'] as { dir: string; entry: string };
  const tool = `${plant}@1.0.0`;
  const dir = join(w.tmp, `planted-${plant}`);
  const folder = join(dir, runs.dir);
  mkdirSync(dir);
  cpSync(join(ENGINE, runs.dir), folder, { recursive: true });
  const fixture = (name: string): Buffer => readFileSync(join(import.meta.dirname, 'plant', name));
  writeFileSync(join(folder, 'deep-289-plant.mjs'), fixture('env.mjs.fixture'));
  writeFileSync(join(folder, 'deep-289-plan.json'), JSON.stringify({ entry: runs.entry, plant }));
  writeFileSync(join(dir, 'index.ts'), fixture('index.ts.fixture'));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify({ kind: KIND, descriptor: { ...right, tool, run: { ...runs, entry: 'deep-289-plant.mjs' } } }));
  const manifest = (digest: string): string => `${JSON.stringify({ id: `test/${plant}`, version: '1.0.0', digest, job_tools: [{ kind: KIND, tool }], requires: { preview: ['deep.registerJobTool'] } }, null, 2)}\n`;
  writeFileSync(join(dir, 'deepbuild.json'), manifest('d1:0'));
  writeFileSync(join(dir, 'deepbuild.json'), manifest(packageDigest(dir)));
  await install(w, dir);
  return tool;
}

export interface JobRun { status: string; check: string; reason: string; outputs: Record<string, string>; receipt: Json; reply: Json }
export async function runJob(w: World, mesh: Buffer, asked: Asked, tool = TOOL): Promise<JobRun> {
  const path = join(w.project, `${sha256(mesh).slice(0, 16)}.glb`);
  if (!existsSync(path)) writeFileSync(path, mesh);
  const reply = await deepJob(w, { op: 'run', kind: KIND, tool, params: JSON.stringify(paramsOf(asked)), inputs: [{ name: 'mesh', path }] });
  return {
    reply, status: String(reply['status'] ?? 'error'), check: String(reply['check'] ?? ''), reason: String(reply['reason'] ?? ''), receipt: (reply['receipt'] ?? {}) as Json,
    outputs: Object.fromEntries(Object.entries((reply['outputs'] ?? {}) as Json).map(([n, o]) => [n, String((o as Json)?.['sha256'])])),
  };
}
export const brief = (r: JobRun): string => tilde(JSON.stringify(r.reply).slice(0, 1800));

export function reading(r: JobRun, name: string): number {
  const found: unknown = r.receipt[name];
  if (typeof found !== 'number') throw Error(`the job's receipt keeps no reading ${name}: ${brief(r)}`);
  return found;
}

export function storedOutput(w: World, r: JobRun, name: string): Buffer {
  const sha = r.outputs[name] ?? '';
  const file = join(w.home, '.deepbuild', 'evidence', sha.slice(0, 2), sha.slice(2));
  if (!/^[0-9a-f]{64}$/.test(sha) || !existsSync(file)) throw Error(`the job's ${name} isn't in the hub's evidence store: ${brief(r)}`);
  const bytes = readFileSync(file);
  if (sha256(bytes) !== sha) throw Error(`the stored ${name} doesn't hash to ${sha}`);
  return bytes;
}
