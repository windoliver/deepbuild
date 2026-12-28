import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll } from 'vitest';
import { glb, highSphere, lowSphere, type HighMesh, type LowMesh } from './sphere.ts';

export * from './sphere.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const BAKE = join(REPO, 'packages/jobs/bake');
const HERE = fileURLToPath(new URL('./', import.meta.url));
export const KIND = 'bake';
export const TOOL = 'deep-bake@1.0.0';
export const AC = { 1: 'AC1 #1913.f1b1fbc8', 2: 'AC2 #1913.a75dfcd8' } as const;

export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
export const show = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1913-'));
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
  request(method: string, params: Line, timeoutMs = 1_200_000): Promise<Line> {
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1913', version: '0' } });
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
async function toolsOf(w: World, kind: string): Promise<string[]> {
  const o = await job(w, { op: 'list' });
  if (o.isError || !Array.isArray(o.value.kinds)) throw Error(`deep_job {op: list} gave no kinds: ${o.text.slice(0, 1500)}`);
  return (((o.value.kinds as Line[]).find((k) => k.kind === kind)?.tools as Line[] | undefined) ?? []).map((t) => String(t.tool));
}

export interface World { home: string; hub: Hub; mcp: Mcp; project: string; confirm: string; tmp: string }
async function install(w: World, folder: string): Promise<void> {
  const ran = await run(['install', folder], w);
  if (ran.code !== 0) throw Error(`deep install ${folder} didn't load it: ${shown(ran)}`);
}
export async function withWorld<T>(body: (w: World) => Promise<T>): Promise<T> {
  if (!existsSync(join(BAKE, 'deepbuild.json'))) throw Error('packages/jobs/bake is missing (no deepbuild.json there)');
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: confirm });
  const mcp = await startMcp(home, project);
  const w: World = { home, hub, mcp, project, confirm, tmp };
  try {
    await install(w, BAKE);
    const tools = await toolsOf(w, KIND);
    if (!tools.includes(TOOL)) throw Error(`deep_job lists ${KIND} with the tools ${show(tools)}, not ${TOOL}`);
    return await body(w);
  } finally { await stop([mcp.child.pid, hub.pid].filter((p): p is number => typeof p === 'number')); }
}

async function rightTool(): Promise<Line> {
  const tools: { kind: string; descriptor: Line }[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, descriptor: unknown) => { tools.push({ kind: String(kind), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(BAKE, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
  if (typeof plugin.default !== 'function') throw Error('packages/jobs/bake/index.ts has no default export');
  await plugin.default(deep);
  const right = tools.find((t) => t.kind === KIND && t.descriptor.tool === TOOL);
  if (!right) throw Error(`packages/jobs/bake registers no ${TOOL} for ${KIND}: ${show(tools.map((t) => `${t.kind}: ${String(t.descriptor.tool)}`))}`);
  const runs = right.descriptor.run as Line | undefined;
  if (typeof runs?.dir !== 'string' || typeof runs.entry !== 'string') throw Error(`${TOOL} doesn't run as its own files (run {dir, entry}): ${show(runs)}`);
  return right.descriptor;
}
const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
export async function plant(w: World, name: 'green-down'): Promise<string> {
  const right = await rightTool();
  const runs = right.run as Line;
  const tool = `${name}@1.0.0`;
  const dir = join(w.tmp, `planted-${name}`);
  const folder = join(dir, String(runs.dir));
  mkdirSync(dir, { recursive: true });
  cpSync(join(BAKE, String(runs.dir)), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-1913-plant.mjs'), readFileSync(join(HERE, 'plant', 'plant.mjs.fixture')));
  writeFileSync(join(folder, 'deep-1913-plan.json'), `${JSON.stringify({ entry: runs.entry, plant: name })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor: { ...right, tool, run: { ...runs, entry: 'deep-1913-plant.mjs' } } }, null, 2)}\n`);
  const manifest: Line = { id: `test/${name}`, version: '1.0.0', digest: 'd1:0', job_tools: [{ kind: KIND, tool }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await install(w, dir);
  const tools = await toolsOf(w, KIND);
  if (!tools.includes(tool)) throw Error(`deep install of the planted ${tool} exits 0 and deep_job doesn't list it for ${KIND}: ${show(tools)}`);
  return tool;
}

export interface JobRun { outcome: Outcome; status: string; outputs: Record<string, string>; receipt: Line; before: number; storedBefore: string[]; kind: string }
export async function runJob(w: World, kind: string, tool: string, params: Line, inputs: { name: string; path: string }[]): Promise<JobRun> {
  const before = await lastPos(w);
  const storedBefore = storedSources(w);
  const outcome = await job(w, { op: 'run', kind, tool, params: JSON.stringify(params), inputs });
  await sleep(300);
  const outputs = Object.fromEntries(Object.entries((outcome.value.outputs ?? {}) as Line).map(([n, o]) => [n, String((o as Line)?.sha256)]));
  return { outcome, status: String(outcome.value.status ?? (outcome.isError ? 'error' : '')), outputs, receipt: (outcome.value.receipt ?? {}) as Line, before, storedBefore, kind };
}
export const brief = (r: JobRun): string => `status ${r.status}; reply ${r.outcome.text.slice(0, 1500)}`;
export async function stored(w: World, r: JobRun, name: string): Promise<Buffer> {
  const sha = r.outputs[name] ?? '';
  if (!/^[0-9a-f]{64}$/.test(sha) || !(await record(w, sha)) || !existsSync(fileOf(w, sha))) throw Error(`the done ${r.kind} run's ${name} ${sha} isn't in the hub's evidence store: ${brief(r)}`);
  const bytes = readFileSync(fileOf(w, sha));
  if (sha256(bytes) !== sha) throw Error(`the stored ${name} doesn't hash to ${sha}`);
  return bytes;
}
export function failure(r: JobRun): { check: string; reason: string } {
  if (r.status !== 'failed') throw Error(`the run isn't failed by an output check: ${brief(r)}`);
  return { check: String(r.outcome.value.check ?? ''), reason: String(r.outcome.value.reason ?? r.outcome.text) };
}
export async function keptNothing(w: World, r: JobRun): Promise<string[]> {
  const prefix = `job:${r.kind}/`;
  const ev = (await events(w, r.before)).filter((e) => e.kind === 'evidence.stored').map((e) => (e.data ?? e) as Line);
  const kept: string[] = [];
  for (const e of ev) { const rec = await record(w, String(e.sha256)); if (String(rec?.source ?? '').startsWith(prefix)) kept.push(`${rec!.source} ${e.sha256}`); }
  return [...kept, ...storedSources(w).filter((s) => s.startsWith(prefix) && !r.storedBefore.includes(s))];
}

export const SIZE = 1024;
export const DISTANCE = 0.05;
export const MAPS = ['normal', 'curvature'];
export interface Spheres { low: LowMesh; high: HighMesh; mesh: string; source: string; sha: string }
export function spheres(w: World): Spheres {
  const low = lowSphere();
  const high = highSphere();
  const bytes = glb(high);
  const mesh = join(w.project, 'low-sphere.json');
  const source = join(w.project, 'high-sphere.glb');
  writeFileSync(mesh, JSON.stringify(low));
  writeFileSync(source, bytes);
  return { low, high, mesh, source, sha: sha256(bytes) };
}
export async function bakeAsset(w: World, s: Spheres, cage: number, tool = TOOL): Promise<JobRun> {
  const params = { from: 'asset', mode: 'atlas', maps: MAPS, size: SIZE, uv: 'uv1', source: s.sha, cage, distance: DISTANCE };
  return runJob(w, KIND, tool, params, [{ name: 'mesh', path: s.mesh }, { name: 'source', path: s.source }]);
}

export interface Image { width: number; height: number; rgba: Uint8Array }
export const texel = (im: Image, x: number, y: number): [number, number, number, number] => {
  const o = (y * im.width + x) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
};
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || color !== 6 || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}, not 8-bit RGBA`);
  const stride = width * 4;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? line[i - 4]! : 0; const b = previous[i]!; const c = i >= 4 ? previous[i - 4]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    rgba.set(line, y * stride);
    previous = line;
  }
  return { width, height, rgba };
}

export const PROOF_DIR = join(tmpdir(), 'deep-1913-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
