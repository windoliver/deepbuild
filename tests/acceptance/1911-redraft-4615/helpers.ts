import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { readUnwrapped, type Unwrapped } from './glb.ts';
import { namesNumber, type Chart } from './measures.ts';

export * from './glb.ts';
export * from './measures.ts';
export * from './fixtures.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const UNWRAP = join(REPO, 'packages/jobs/unwrap');
const HERE = fileURLToPath(new URL('./', import.meta.url));
export const KIND = 'unwrap';
export const TOOL = 'planar-unwrap@1.0.0';
export const CHECK = 'unwrap.charts';
export const AC = {
  1: "AC1 #1911.16e33ce2 A stub unwrap tool whose output lays two of the chest's charts over each other and flips one triangle fails the job, naming both charts and the triangle, and nothing it made is stored; a stub whose stretch at the 99th percentile passes the bound fails, naming the chart; their twin passes; a job that checks only the padding between charts passes the first stub and fails this test",
  2: 'AC2 #1911.dfe357f7 A stub unwrap whose charts touch fails the padding rule, naming both charts; its 4 px twin passes',
  3: 'AC3 #1911.906be65b Three planes of 1, 2 and 4 m sides unwrapped together at `texel_density: 64 px/m` get charts whose texel densities agree within 1%; a planted unwrap that packs each chart at its own scale fails, naming the chart and its density',
  4: "AC4 #1911.ac513cce One mesh placed four times, once mirrored and once scaled non-uniformly, unwrapped for a bake, gets four sets of charts with no two overlapping in uv1; a planted unwrap that reuses the shared mesh's charts fails, naming both items",
  5: "AC5 #1911.d27350da When the charts at the declared density can't fit `resolution` with `padding`, the job fails naming the smallest resolution that fits, stores nothing, and the input asset's hash is unchanged",
  6: "AC6 #1911.9d566ffb A mesh with 10 zero-area faces and one non-manifold edge finishes, keeps every face in its original order, and lists the 10 faces as excluded in its receipt; a planted tool that drops them silently fails on the face count. Every vertex split at a seam carries its source vertex's position, normal, uv0, joints and weights bit for bit",
} as const;

export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
export const show = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1911r-'));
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
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|GIT_)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;
function run(args: readonly string[], w: World): Promise<Ran> {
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

interface Hub { pid: number; socket: string; root: string }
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
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild') };
}

async function control(w: World, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: the hub gave no answer to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1911-redraft', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}
async function job(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}
async function toolsOf(w: World): Promise<string[]> {
  const o = await job(w, { op: 'list' });
  if (o.isError || !Array.isArray(o.value.kinds)) throw Error(`deep_job {op: list} gave no kinds: ${o.text.slice(0, 1500)}`);
  return (((o.value.kinds as Line[]).find((k) => k.kind === KIND)?.tools as Line[] | undefined) ?? []).map((t) => String(t.tool));
}

export interface World { home: string; hub: Hub; mcp: Mcp; project: string; confirm: string; tmp: string; plants: Map<string, string> }
async function install(w: World, folder: string): Promise<void> {
  const ran = await run(['install', folder], w);
  if (ran.code !== 0) throw Error(`deep install ${folder} didn't load it: ${shown(ran)}`);
}
export async function withWorld<T>(body: (w: World) => Promise<T>): Promise<T> {
  if (!existsSync(join(UNWRAP, 'deepbuild.json'))) throw Error('packages/jobs/unwrap is missing (no deepbuild.json there)');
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
  try {
    await install(w, UNWRAP);
    const tools = await toolsOf(w);
    if (!tools.includes(TOOL)) throw Error(`deep_job lists ${KIND} with the tools ${show(tools)}, not ${TOOL}`);
    return await body(w);
  } finally { await stop([mcp.child.pid, hub.pid].filter((p): p is number => typeof p === 'number')); }
}

export type PlantName = 'overlap-and-flip' | 'stretched' | 'charts-touch' | 'own-scale' | 'shares-charts' | 'drops-degenerate';
async function rightTool(): Promise<Line> {
  const tools: { kind: string; descriptor: Line }[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, descriptor: unknown) => { tools.push({ kind: String(kind), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(UNWRAP, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
  if (typeof plugin.default !== 'function') throw Error('packages/jobs/unwrap/index.ts has no default export');
  await plugin.default(deep);
  const right = tools.find((t) => t.kind === KIND && t.descriptor.tool === TOOL);
  if (!right) throw Error(`packages/jobs/unwrap registers no ${TOOL} for ${KIND}: ${show(tools.map((t) => `${t.kind}: ${String(t.descriptor.tool)}`))}`);
  const runs = right.descriptor.run as Line | undefined;
  if (typeof runs?.dir !== 'string' || typeof runs.entry !== 'string') throw Error(`${TOOL} doesn't run as its own files (run {dir, entry}): ${show(runs)}`);
  return right.descriptor;
}
const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
export async function plant(w: World, name: PlantName): Promise<string> {
  const right = await rightTool();
  const runs = right.run as Line;
  const tool = `${name}@1.0.0`;
  const dir = join(w.tmp, `planted-${name}`);
  const folder = join(dir, String(runs.dir));
  mkdirSync(dir, { recursive: true });
  cpSync(join(UNWRAP, String(runs.dir)), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-1911-plant.mjs'), readFileSync(join(HERE, 'plant', 'plant.mjs.fixture')));
  writeFileSync(join(folder, 'deep-1911-plan.json'), `${JSON.stringify({ entry: runs.entry, plant: name })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor: { ...right, tool, run: { ...runs, entry: 'deep-1911-plant.mjs' } } }, null, 2)}\n`);
  const manifest: Line = { id: `test/${name}`, version: '1.0.0', digest: 'd1:0', job_tools: [{ kind: KIND, tool }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await install(w, dir);
  const tools = await toolsOf(w);
  if (!tools.includes(tool)) throw Error(`deep install of the planted ${tool} exits 0 and deep_job doesn't list it for ${KIND}: ${show(tools)}`);
  w.plants.set(tool, folder);
  return tool;
}

export interface Wrote { mesh: Buffer; receipt: Line; unwrapped: Unwrapped }
export function plantWrites(w: World, tool: string, params: Line, mesh: Buffer): Wrote {
  const folder = w.plants.get(tool);
  if (!folder) throw Error(`${tool} isn't planted in this world`);
  const input = JSON.stringify({ params, inputs: { mesh: mesh.toString('base64') } });
  const ran = spawnSync(NODE, [join(folder, 'deep-1911-plant.mjs')], { cwd: folder, input, env: { PATH: '/usr/bin:/bin', HOME: folder, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` }, maxBuffer: 256 * 1024 * 1024 });
  const answer = parse(String(ran.stdout ?? ''));
  if (ran.status !== 0 || !answer?.outputs?.mesh) throw Error(`${tool} run on its own with the same params and mesh wrote no mesh: exit ${ran.status}, ${show(answer ?? String(ran.stdout).slice(0, 600))}, stderr ${String(ran.stderr).slice(-600)}`);
  const out = Buffer.from(String(answer.outputs.mesh), 'base64');
  return { mesh: out, receipt: parse(Buffer.from(String(answer.outputs.receipt ?? ''), 'base64').toString('utf8')) ?? {}, unwrapped: readUnwrapped(out) };
}

export interface JobRun { outcome: Outcome; status: string; outputs: Record<string, string>; receipt: Line; before: number; storedBefore: string[] }
let files = 0;
export function writeInput(w: World, name: string, bytes: Buffer): string {
  const path = join(w.project, `${name}-${++files}.glb`);
  writeFileSync(path, bytes);
  return path;
}
export function unwrapParams(texelDensity: number, resolution: number, padding = 4): Line {
  return { uv: 'uv1', texel_density: texelDensity, resolution, padding, rotate_charts: true, by_material: false };
}
export async function runJob(w: World, tool: string, params: Line, path: string): Promise<JobRun> {
  const before = await lastPos(w);
  const storedBefore = storedSources(w);
  const outcome = await job(w, { op: 'run', kind: KIND, tool, params: JSON.stringify(params), inputs: [{ name: 'mesh', path }] });
  await sleep(300);
  const outputs = Object.fromEntries(Object.entries((outcome.value.outputs ?? {}) as Line).map(([n, o]) => [n, String((o as Line)?.sha256)]));
  return { outcome, status: String(outcome.value.status ?? (outcome.isError ? 'error' : '')), outputs, receipt: (outcome.value.receipt ?? {}) as Line, before, storedBefore };
}
export const brief = (r: JobRun): string => `status ${r.status}; reply ${r.outcome.text.slice(0, 1500)}`;
export async function stored(w: World, r: JobRun, name: string): Promise<Buffer> {
  const sha = r.outputs[name] ?? '';
  if (!/^[0-9a-f]{64}$/.test(sha) || !(await record(w, sha)) || !existsSync(fileOf(w, sha))) throw Error(`the ${KIND} run's ${name} ${sha} isn't in the hub's evidence store: ${brief(r)}`);
  const bytes = readFileSync(fileOf(w, sha));
  if (sha256(bytes) !== sha) throw Error(`the stored ${name} doesn't hash to ${sha}`);
  return bytes;
}
export interface Done { run: JobRun; mesh: Buffer; receipt: Line; unwrapped: Unwrapped }
export async function unwrapDone(w: World, tool: string, params: Line, path: string): Promise<Done> {
  const ran = await runJob(w, tool, params, path);
  if (ran.status !== 'done') throw Error(`the ${tool} unwrap isn't done: ${brief(ran)}`);
  const mesh = await stored(w, ran, 'mesh');
  const receipt = JSON.parse((await stored(w, ran, 'receipt')).toString('utf8')) as Line;
  return { run: ran, mesh, receipt, unwrapped: readUnwrapped(mesh) };
}
export function failure(r: JobRun): { check: string; reason: string } {
  if (r.status !== 'failed') throw Error(`the run isn't failed by an output check: ${brief(r)}`);
  return { check: String(r.outcome.value.check ?? ''), reason: String(r.outcome.value.reason ?? r.outcome.text) };
}
export async function keptNothing(w: World, r: JobRun): Promise<string[]> {
  const prefix = `job:${KIND}/`;
  const ev = (await events(w, r.before)).filter((e) => e.kind === 'evidence.stored').map((e) => (e.data ?? e) as Line);
  const kept: string[] = [];
  for (const e of ev) { const rec = await record(w, String(e.sha256)); if (String(rec?.source ?? '').startsWith(prefix)) kept.push(`${rec!.source} ${e.sha256}`); }
  return [...kept, ...storedSources(w).filter((s) => s.startsWith(prefix) && !r.storedBefore.includes(s))];
}

export function chartIdOf(receipt: Line, u: Unwrapped, chart: Chart): string | number {
  const face = u.faces[chart.faces[0]!]!.local;
  const listed = ((receipt.charts ?? []) as Line[]).find((c) => String(c.item) === chart.item && Array.isArray(c.faces) && c.faces.includes(face));
  if (!listed) throw Error(`the tool's own receipt lists no chart of item ${chart.item} holding face ${face}: ${show(receipt.charts)}`);
  return listed.chart as string | number;
}
export function namesChart(text: string, id: string | number): boolean {
  return typeof id === 'number' ? namesNumber(text, id) : text.includes(String(id));
}

export const PROOF_DIR = join(tmpdir(), 'deep-1911-redraft-4615-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
