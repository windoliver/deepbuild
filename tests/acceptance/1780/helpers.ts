import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { readUnwrapped, type Unwrapped } from './glb.ts';

export * from './glb.ts';
export * from './measure.ts';
export * from './meshes.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const UNWRAP = join(REPO, 'packages/jobs/unwrap');
export const ENGINE = join(REPO, 'packages/jobs/engine');
const HERE = fileURLToPath(new URL('./', import.meta.url));
export const TOOLS = { unwrap: 'planar-unwrap@1.0.1', xatlas: 'xatlas@1.1.0', tangents: 'mikktspace@1.0.1' } as const;
export const CONSTRAINTS = 'unwrap.constraints';
export const TANGENT_CHECK = 'geometry.tangents';

export type Line = { [key: string]: any };
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
export const show = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
const dataOf = (e: Line): Line => (typeof e.data === 'string' ? parse(e.data) ?? {} : e.data ?? {});

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1780-'));
  made.push(dir);
  return dir;
}
const owned = new Map<number, ChildProcess>();
const own = (child: ChildProcess): void => { if (child.pid) owned.set(child.pid, child); };
const running = (child: ChildProcess): boolean => child.exitCode === null && child.signalCode === null;
function exited(child: ChildProcess, ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (!running(child)) { resolve(); return; }
    const timer = setTimeout(resolve, ms); // deadline: a stopped process gets this long to exit before SIGKILL
    child.once('exit', () => { clearTimeout(timer); resolve(); });
  });
}
async function stop(children: ChildProcess[]): Promise<void> {
  for (const child of children) if (running(child)) try { child.kill('SIGTERM'); } catch {}
  await Promise.all(children.map((child) => exited(child, 5000)));
  for (const child of children) { if (running(child)) try { child.kill('SIGKILL'); } catch {} if (child.pid) owned.delete(child.pid); }
}
afterAll(async () => {
  await stop([...owned.values()]);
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
interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;
function deep(args: readonly string[], w: World): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: w.project, env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), stdio: ['ignore', 'pipe', 'pipe'] });
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000); // deadline: a deep command that hangs past 5 minutes is killed and reads as failed
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

interface Hub { pid: number; socket: string; root: string }
async function startHub(home: string, env: Record<string, string>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 120_000); // deadline: a hub that prints no ready line in 2 minutes is BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild') };
}

async function control(w: World, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: the hub gave no answer to ${method} within ${timeoutMs} ms`)); }, timeoutMs); // deadline: a control call the hub never answers fails the test
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
}
async function events(w: World, after = 0): Promise<Line[]> {
  const all: Line[] = [];
  for (let from = after; ;) {
    const reply = await control(w, 'events.read', { after: from, limit: 1000 });
    if (reply.error) throw Error(`BLOCKED: events.read was refused: ${show(reply.error)}`);
    const page = reply.result.events as Line[];
    all.push(...page);
    if (page.length < 1000) return all;
    from = page[page.length - 1]!.log_pos;
  }
}
async function lastPos(w: World): Promise<number> {
  const all = await events(w);
  return all.length ? Math.max(...all.map((e) => Number(e.log_pos))) : 0;
}
async function record(w: World, sha: string): Promise<Line | undefined> {
  const reply = await control(w, 'evidence.read', { sha });
  return reply.error ? undefined : (reply.result?.evidence as Line | undefined);
}
const fileOf = (w: World, sha: string): string => join(w.hub.root, 'evidence', sha.slice(0, 2), sha.slice(2));
function storedSources(w: World): string[] {
  const journal = join(w.hub.root, 'evidence', 'records.jsonl');
  if (!existsSync(journal)) return [];
  return readFileSync(journal, 'utf8').split('\n').map((l) => parse(l)).filter((l): l is Line => typeof l?.source === 'string' && typeof l.sha256 === 'string' && existsSync(fileOf(w, l.sha256))).map((l) => `${l.source} ${l.sha256}`);
}

export interface Outcome { isError: boolean; value: Line; text: string }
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
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs); // deadline: a tool call deep mcp never answers fails the test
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1780', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}
async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}
async function toolsOf(w: World, kind: string): Promise<string[]> {
  const o = await deepJob(w, { op: 'list' });
  if (o.isError || !Array.isArray(o.value.kinds)) throw Error(`deep_job {op: list} gave no kinds: ${o.text.slice(0, 1500)}`);
  return (((o.value.kinds as Line[]).find((k) => k.kind === kind)?.tools as Line[] | undefined) ?? []).map((t) => String(t.tool));
}

export type Package = 'unwrap' | 'engine';
const FOLDERS: Record<Package, { dir: string; kinds: [string, string][] }> = {
  unwrap: { dir: UNWRAP, kinds: [['unwrap', TOOLS.unwrap], ['unwrap', TOOLS.xatlas]] },
  engine: { dir: ENGINE, kinds: [['tangents', TOOLS.tangents]] },
};
export interface World { home: string; hub: Hub; mcp: Mcp; project: string; confirm: string; tmp: string; plants: Map<string, string> }
async function install(w: World, folder: string): Promise<void> {
  const ran = await deep(['install', folder], w);
  if (ran.code !== 0) throw Error(`deep install ${folder} didn't load it: ${shown(ran)}`);
}
export async function openWorld(packages: Package[]): Promise<World> {
  for (const p of packages) if (!existsSync(join(FOLDERS[p].dir, 'deepbuild.json'))) throw Error(`${FOLDERS[p].dir} is missing (no deepbuild.json there)`);
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: confirm });
  const mcp = await startMcp(home, project);
  const w: World = { home, hub, mcp, project, confirm, tmp, plants: new Map() };
  for (const p of packages) {
    await install(w, FOLDERS[p].dir);
    for (const [kind, tool] of FOLDERS[p].kinds) {
      const tools = await toolsOf(w, kind);
      if (!tools.includes(tool)) throw Error(`deep_job lists ${kind} with the tools ${show(tools)}, not ${tool}`);
    }
  }
  return w;
}

async function registeredTool(folder: string, kind: string, tool: string): Promise<Line> {
  const tools: { kind: string; descriptor: Line }[] = [];
  const api = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (k: unknown, descriptor: unknown) => { tools.push({ kind: String(k), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(folder, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
  if (typeof plugin.default !== 'function') throw Error(`${folder}/index.ts has no default export`);
  await plugin.default(api);
  const right = tools.find((t) => t.kind === kind && t.descriptor.tool === tool);
  if (!right) throw Error(`${folder} registers no ${tool} for ${kind}: ${show(tools.map((t) => `${t.kind}: ${String(t.descriptor.tool)}`))}`);
  const runs = right.descriptor.run as Line | undefined;
  if (typeof runs?.dir !== 'string' || typeof runs.entry !== 'string') throw Error(`${tool} doesn't run as its own files (run {dir, entry}): ${show(runs)}`);
  return right.descriptor;
}
const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');

export type UnwrapPlant = 'ignores-pins' | 'slides-lock';
export type TangentPlant = 'w-plus' | 'averages-seam' | 'face-tangent' | 'lists-none' | 'first-face';
export async function plant(w: World, kind: 'unwrap' | 'tangents', name: UnwrapPlant | TangentPlant): Promise<string> {
  const source = kind === 'unwrap' ? UNWRAP : ENGINE;
  const right = await registeredTool(source, kind, kind === 'unwrap' ? TOOLS.unwrap : TOOLS.tangents);
  const runs = right.run as Line;
  const tool = `${name}@1.0.0`;
  const dir = join(w.tmp, `planted-${name}`);
  const folder = join(dir, String(runs.dir));
  mkdirSync(dir, { recursive: true });
  cpSync(join(source, String(runs.dir)), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-1780-plant.mjs'), readFileSync(join(HERE, 'plant', 'env.mjs.fixture')));
  writeFileSync(join(folder, 'deep-1780-plan.json'), `${JSON.stringify({ entry: runs.entry, plant: name })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind, descriptor: { ...right, tool, run: { ...runs, entry: 'deep-1780-plant.mjs' } } }, null, 2)}\n`);
  const manifest = { id: `test/${name}`, version: '1.0.0', job_tools: [{ kind, tool }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: 'd1:0' }, null, 2)}\n`);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  await install(w, dir);
  const tools = await toolsOf(w, kind);
  if (!tools.includes(tool)) throw Error(`deep install of the planted ${tool} exits 0 and deep_job doesn't list it for ${kind}: ${show(tools)}`);
  w.plants.set(tool, folder);
  return tool;
}

export function plantAlone(w: World, tool: string, params: Line, mesh: Buffer): Unwrapped {
  const folder = w.plants.get(tool);
  if (!folder) throw Error(`${tool} isn't planted in this world`);
  const input = JSON.stringify({ params, inputs: { mesh: mesh.toString('base64') } });
  const ran = spawnSync(NODE, [join(folder, 'deep-1780-plant.mjs')], { cwd: folder, input, env: { PATH: '/usr/bin:/bin', HOME: folder, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` }, maxBuffer: 1 << 30 });
  const answer = parse(String(ran.stdout ?? ''));
  if (ran.status !== 0 || !answer?.outputs?.mesh) throw Error(`${tool} run on its own wrote no mesh: exit ${ran.status}, ${show(answer ?? String(ran.stdout).slice(0, 600))}, stderr ${String(ran.stderr).slice(-600)}`);
  return readUnwrapped(Buffer.from(String(answer.outputs.mesh), 'base64'));
}

let files = 0;
export function writeInput(w: World, name: string, bytes: Buffer): string {
  const path = join(w.project, `${name}-${++files}.glb`);
  writeFileSync(path, bytes);
  return path;
}
export interface JobRun { outcome: Outcome; status: string; reason: string; check: string; outputs: Record<string, string>; receipt: Line; started: number; inputSha: { before: string; after: string }; before: number; storedBefore: string[]; kind: string; tool: string }
export async function runJob(w: World, kind: string, tool: string, params: Line, meshPath: string): Promise<JobRun> {
  const before = await lastPos(w);
  const storedBefore = storedSources(w);
  const shaBefore = sha256(readFileSync(meshPath));
  const outcome = await deepJob(w, { op: 'run', kind, tool, params: JSON.stringify(params), inputs: [{ name: 'mesh', path: meshPath }] });
  const started = (await events(w, before)).filter((e) => e.kind === 'process.starting').length;
  const outputs = Object.fromEntries(Object.entries((outcome.value.outputs ?? {}) as Line).map(([n, o]) => [n, String((o as Line)?.sha256)]));
  return {
    outcome, status: String(outcome.value.status ?? (outcome.isError ? 'error' : '')), reason: String(outcome.value.reason ?? outcome.text), check: String(outcome.value.check ?? ''),
    outputs, receipt: (outcome.value.receipt ?? {}) as Line, started, inputSha: { before: shaBefore, after: sha256(readFileSync(meshPath)) }, before, storedBefore, kind, tool,
  };
}
export const brief = (r: JobRun): string => `${r.kind} on ${r.tool}: status ${r.status}, ${r.started} processes started; reply ${r.outcome.text.slice(0, 1500)}`;
export async function stored(w: World, r: JobRun, name: string): Promise<Buffer> {
  const sha = r.outputs[name] ?? '';
  if (!/^[0-9a-f]{64}$/.test(sha) || !(await record(w, sha)) || !existsSync(fileOf(w, sha))) throw Error(`the ${r.kind} run's ${name} ${sha} isn't in the hub's evidence store: ${brief(r)}`);
  const bytes = readFileSync(fileOf(w, sha));
  if (sha256(bytes) !== sha) throw Error(`the stored ${name} doesn't hash to ${sha}`);
  return bytes;
}
export async function storedMesh(w: World, r: JobRun): Promise<Unwrapped> { return readUnwrapped(await stored(w, r, 'mesh')); }
export async function storedReceipt(w: World, r: JobRun): Promise<Line> { return JSON.parse((await stored(w, r, 'receipt')).toString('utf8')) as Line; }
export async function keptNothing(w: World, r: JobRun): Promise<string[]> {
  const prefix = `job:${r.kind}/`;
  const ev = (await events(w, r.before)).filter((e) => e.kind === 'evidence.stored').map(dataOf);
  const kept: string[] = [];
  for (const e of ev) { const rec = await record(w, String(e.sha256)); if (String(rec?.source ?? '').startsWith(prefix)) kept.push(`${rec!.source} ${e.sha256}`); }
  return [...kept, ...storedSources(w).filter((s) => s.startsWith(prefix) && !r.storedBefore.includes(s))];
}

export const PROOF_DIR = join(tmpdir(), 'deep-1780-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
