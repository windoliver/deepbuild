import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';
import { glb, merge, readGlb, sha256, type Mesh } from './fixtures/planted/mesh.mjs';

export { sha256 };
export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
const HERE = fileURLToPath(new URL('./', import.meta.url));
const PLANTED_DIR = join(HERE, 'fixtures', 'planted');
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #444.7950e11e', 2: 'AC2 #444.cdb7ad07', 3: 'AC3 #444.311c68fb', 4: 'AC4 #444.5ec6815e', 5: 'AC5 #444.e0ddfc07', 6: 'AC6 #444.0300fc7b',
  7: 'AC7 #444.12d70f7d', 8: 'AC8 #444.433f5643', 9: 'AC9 #444.288d7ba8', 10: 'AC10 #444.5aadc035', 11: 'AC11 #444.25b086e3', 12: 'AC12 #444.3b4dca3f',
} as const;
export const RENDER_TOOL = 'path-tracer@1.0.0';

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
export const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function ok(failure: string, what: string): void {
  expect(failure, what).toBe('');
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh444-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
const servers: http.Server[] = [];
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const s of servers.splice(0)) s.close();
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {  }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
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
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

export function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs?: number; input?: string }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: [o.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    if (o.input !== undefined) { child.stdin!.on('error', () => undefined); child.stdin!.end(o.input); }
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? TIMEOUT);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

const targetDir = (): string => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const builds = new Map<string, Promise<string>>();
function cargo(args: string[]): Promise<string> {
  const key = args.join(' ');
  let built = builds.get(key);
  if (!built) {
    built = runProgram(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '1440', '--', join(REPO, 'scripts/lease'), 'cargo', ...args], {
      cwd: REPO,
      env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0', DEEP_LEASE_WAIT: '1440' },
      timeoutMs: 1440 * 60_000,
    }).then((r) => (r.code === 0 ? '' : `BLOCKED: cargo ${key} (through scripts/throttle.mjs build) exits ${String(r.code)}: ${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-2500)}; this is not a pass`));
    builds.set(key, built);
  }
  return built;
}

export async function deepHook(): Promise<{ path: string } | string> {
  const path = join(targetDir(), 'debug', 'deep-hook');
  if (existsSync(path)) return { path };
  const error = await cargo(['build', '--locked', '-p', 'deep-hook']);
  if (error) return error;
  return existsSync(path) ? { path } : `BLOCKED: cargo built deep-hook and ${path} isn't there; this is not a pass`;
}

let showBuilt: Promise<string> | undefined;
export function deepShow(): Promise<string> {
  showBuilt ??= cargo(['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']).then((error) => {
    if (error) return error;
    const bin = join(tempDir(), 'deep-show');
    copyFileSync(join(targetDir(), 'debug', 'deep-show'), bin);
    return bin;
  });
  return showBuilt;
}
export async function showBin(): Promise<string> {
  const bin = await deepShow();
  ok(bin.startsWith('BLOCKED:') ? bin : '', 'deep-show builds with the full feature set');
  return bin;
}

interface HubProcess { pid: number; socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch {  }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  }
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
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

export async function events(w: World, after = 0): Promise<Line[]> {
  const all: Line[] = [];
  for (let from = after; ;) {
    const reply = await control(w, 'events.read', { after: from, limit: 1000 });
    if (reply.error) throw Error(`BLOCKED: events.read was refused: ${show(reply.error)}`);
    const page = (reply.result?.events ?? []) as Line[];
    all.push(...page);
    if (page.length < 1000) return all;
    from = page[page.length - 1]!.log_pos;
  }
}
export async function lastPos(w: World): Promise<number> {
  const all = await events(w);
  return all.length ? Math.max(...all.map((e) => Number(e.log_pos))) : 0;
}
const dataOf = (e: Line): Line => (typeof e.data === 'string' ? parse(e.data) ?? {} : e.data ?? {});
export interface Ask { handle: string; kind: string; text: string }
export async function unblockAsks(w: World, after: number): Promise<Ask[]> {
  return (await events(w, after)).filter((e) => e.kind === 'ask.created' && dataOf(e).kind === 'unblock')
    .map((e) => ({ handle: `ask:${String(e.id)}`, kind: String(dataOf(e).kind), text: JSON.stringify(dataOf(e)) }));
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
async function startMcp(home: string, cwd: string): Promise<Mcp> {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-444', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; project: string; hub: HubProcess; mcp: Mcp }

async function openWorld(): Promise<World | string> {
  if (!existsSync(CLI)) return `BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`;
  const hook = await deepHook();
  if (typeof hook === 'string') return hook;
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  let why = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
      const mcp = await startMcp(home, project);
      return { tmp, home, project, hub, mcp };
    } catch (e) { why = first(message(e)); }
  }
  return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`;
}

export const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

export async function job(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export async function listed(w: World): Promise<Line[] | string> {
  let l: Outcome;
  try { l = await job(w, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${first(message(e))}; this is not a pass`; }
  if (l.isError || !Array.isArray(l.value.kinds)) return `deep_job {op: list} gave no kinds: ${l.text.slice(0, 900)}`;
  return l.value.kinds as Line[];
}
export async function toolsOf(w: World, kind: string): Promise<string[] | string> {
  const kinds = await listed(w);
  if (typeof kinds === 'string') return kinds;
  const k = kinds.find((x) => x.kind === kind);
  if (!k) return `deep_job lists no kind ${kind}; it lists ${kinds.map((x) => String(x.kind)).join(', ') || 'none'}`;
  return Array.isArray(k.tools) ? (k.tools as Line[]).map((t) => String(t.tool)) : [];
}

export function manifestTool(kind: string): string {
  const file = join(PLUGIN, 'deepbuild.json');
  if (!existsSync(file)) return '';
  const manifest = parse(readFileSync(file, 'utf8')) ?? {};
  const mine = (Array.isArray(manifest.job_tools) ? (manifest.job_tools as Line[]) : []).filter((t) => t.kind === kind).map((t) => String(t.tool));
  return mine.length === 1 ? mine[0]! : '';
}

export interface Hub { w: World; tools: Record<string, string>; evidence: string }

const opened = new Map<string, Promise<Hub | string>>();
export function openHub(kinds: readonly string[], name = 'main'): Promise<Hub | string> {
  let p = opened.get(name);
  if (!p) {
    p = (async () => {
      const w = await openWorld();
      if (typeof w === 'string') return w;
      const ran = await install(w, PLUGIN);
      if (ran.code !== 0) return `BLOCKED: deep install packages/jobs/asset-tools didn't load it: ${shown(ran)}; this is not a pass`;
      const tools: Record<string, string> = {};
      for (const kind of kinds) {
        const listedTools = await toolsOf(w, kind);
        if (typeof listedTools === 'string') return listedTools;
        if (kind === 'render') continue;
        const tool = manifestTool(kind);
        if (!tool) return `packages/jobs/asset-tools/deepbuild.json lists no single tool for the job kind ${kind} in job_tools (README: Surface choices)`;
        if (!listedTools.includes(tool)) return `deep_job lists ${kind} without its tool ${tool}; it lists ${listedTools.join(', ') || 'no tool'}`;
        tools[kind] = tool;
      }
      return { w, tools, evidence: join(w.home, '.deepbuild', 'evidence') };
    })();
    opened.set(name, p);
  }
  return p;
}
export async function hubOf(kinds: readonly string[], name = 'main'): Promise<Hub> {
  const hub = await openHub(kinds, name);
  ok(typeof hub === 'string' ? hub : '', `a hub with packages/jobs/asset-tools installed, listing the kinds ${kinds.join(', ')} with their tools`);
  return hub as Hub;
}

export function writeInput(hub: Hub, name: string, bytes: Uint8Array): { path: string; sha: string } {
  const path = join(hub.w.tmp, name);
  writeFileSync(path, bytes);
  return { path, sha: sha256(bytes) };
}

export interface Input { name: string; path?: string; sha256?: string }
export interface Run { outcome: Outcome; started: number }
export async function runJob(hub: Hub, kind: string, params: Line, inputs: Input[], tool = hub.tools[kind]!): Promise<Run> {
  const before = await lastPos(hub.w);
  const outcome = await job(hub.w, {
    op: 'run', kind, tool, params: JSON.stringify(params),
    inputs: inputs.map((i) => (i.path ? { name: i.name, sha256: null, path: i.path } : { name: i.name, sha256: i.sha256 })),
  });
  await sleep(500);
  const started = (await events(hub.w, before)).filter((e) => e.kind === 'process.starting').length;
  return { outcome, started };
}

export const statusOf = (o: Outcome): string => String(o.value.status ?? (o.isError ? 'error' : ''));
export function outputsOf(o: Outcome): Record<string, string> {
  const outputs = isObject(o.value.outputs) ? (o.value.outputs as Line) : {};
  return Object.fromEntries(Object.entries(outputs).map(([n, v]) => [n, isObject(v) && typeof v.sha256 === 'string' ? (v.sha256 as string) : '']));
}
export const receiptOf = (o: Outcome): Line => (isObject(o.value.receipt) ? (o.value.receipt as Line) : {});
export const brief = (r: Run): string => `${r.started} process${r.started === 1 ? '' : 'es'} started; reply ${r.outcome.text.slice(0, 1200)}`;

export function stored(hub: Hub, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(hub.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

export interface Done { run: Run; outputs: Record<string, string>; files: Record<string, Buffer>; receipt: Line }
export function doneOf(hub: Hub, run: Run, what: string, names: readonly string[]): Done | string {
  const o = run.outcome;
  if (o.isError || statusOf(o) !== 'done') return `${what} isn't done: ${o.text.slice(0, 1500)}`;
  const outputs = outputsOf(o);
  const files: Record<string, Buffer> = {};
  for (const name of names) {
    const bytes = stored(hub, outputs[name] ?? '');
    if (!bytes) return `${what} is done, and the evidence store holds no ${name} under outputs.${name}.sha256 (${show(o.value.outputs, 600)})`;
    if (sha256(bytes) !== outputs[name]) return `the evidence store's file under ${outputs[name]} hashes to ${sha256(bytes)}`;
    files[name] = bytes;
  }
  return { run, outputs, files, receipt: receiptOf(o) };
}
export async function mustBeDone(hub: Hub, run: Run, what: string, names: readonly string[]): Promise<Done> {
  const d = doneOf(hub, run, what, names);
  ok(typeof d === 'string' ? d : '', `${what} is done with ${names.join(', ')} in the evidence store`);
  return d as Done;
}

export function meshOf(bytes: Buffer, what: string): Mesh[] {
  try { return readGlb(bytes); } catch (e) { return expect.fail(`${what} isn't the glTF binary the README names: ${message(e)}`); }
}
export const whole = (bytes: Buffer, what: string): Mesh => merge(meshOf(bytes, what));
export function jsonOf(bytes: Buffer, what: string): Line {
  const v = parse(bytes.toString('utf8'));
  if (!v) return expect.fail(`${what} isn't a JSON object: ${bytes.toString('utf8').slice(0, 300)}`);
  return v;
}

interface Registered { kind: string; descriptor: Line }
async function rightTool(kind: string, tool: string): Promise<Registered | string> {
  const tools: Registered[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (k: unknown, descriptor: unknown) => { tools.push({ kind: String(k), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
      return async () => undefined;
    },
  });
  try {
    const plugin = await import(pathToFileURL(join(PLUGIN, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
    if (typeof plugin.default !== 'function') return 'packages/jobs/asset-tools/index.ts has no default export to register its tools';
    await plugin.default(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its tools: ${first(message(e))}`;
  }
  const right = tools.find((t) => t.kind === kind && t.descriptor.tool === tool);
  if (!right) return `packages/jobs/asset-tools registers no tool ${tool} for ${kind}`;
  const run = right.descriptor.run;
  if (!isObject(run) || typeof run.dir !== 'string' || typeof run.entry !== 'string') return `${tool} doesn't run as its own files (run {dir, entry}), so no planted tool can run it: ${show(run, 200)}`;
  return right;
}

async function writePlugin(dir: string, id: string, probes: Registered[], hosts: Record<string, string> = {}): Promise<void> {
  const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as { packageDigest: (dir: string) => string };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(PLANTED_DIR, 'index.ts.fixture')));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify(probes, null, 2)}\n`);
  const manifest: Line = {
    id, version: '1.0.0', digest: 'd1:0000000000000000000000000000000000000000000000000000000000000000',
    job_tools: probes.map((p) => ({ kind: p.kind, tool: p.descriptor.tool, ...(hosts[String(p.descriptor.tool)] ? { host: hosts[String(p.descriptor.tool)] } : {}) })),
    requires: { preview: ['deep.registerJobTool'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

export type Plan = { mode: 'isotropic'; target_edge: number } | { mode: 'half_error' } | { mode: 'overlap'; depth: number } | { mode: 'document'; document: string };
export async function installPlanted(hub: Hub, kind: string, planted: string, plan: Plan): Promise<string> {
  const right = await rightTool(kind, hub.tools[kind]!);
  if (typeof right === 'string') return right;
  const dir = join(hub.w.tmp, `planted-${planted.split('@')[0]!}`);
  const run = right.descriptor.run as Line;
  try {
    const tool = join(dir, String(run.dir));
    mkdirSync(dir, { recursive: true });
    cpSync(join(PLUGIN, String(run.dir)), tool, { recursive: true });
    writeFileSync(join(tool, 'deep-444-tool.mjs'), readFileSync(join(PLANTED_DIR, 'tool.mjs.fixture')));
    writeFileSync(join(tool, 'deep-444-mesh.mjs'), readFileSync(join(PLANTED_DIR, 'mesh.mjs')));
    writeFileSync(join(tool, 'deep-444-plan.json'), `${JSON.stringify({ entry: run.entry, ...plan })}\n`);
    await writePlugin(dir, `test/${planted.split('@')[0]!}`, [{ kind, descriptor: { ...right.descriptor, tool: planted, run: { ...run, entry: 'deep-444-tool.mjs' } } }]);
  } catch (e) { return `BLOCKED: the plug-in of ${planted} couldn't be made: ${first(message(e))}; this is not a pass`; }
  const ran = await install(hub.w, dir);
  if (ran.code !== 0) return `deep install of the planted ${planted} was refused, so it never reached the job's checks (README: Planted programs): ${shown(ran)}`;
  const tools = await toolsOf(hub.w, kind);
  if (typeof tools === 'string') return tools;
  if (!tools.includes(planted)) return `deep install of ${planted} exits 0 and deep_job doesn't list it for ${kind}: ${tools.join(', ')}`;
  return '';
}

export async function installTools(hub: Hub, id: string, probes: Registered[], hosts: Record<string, string> = {}, files: Record<string, string> = {}): Promise<Ran> {
  const dir = join(hub.w.tmp, `plugin-${id.replace(/\W/g, '-')}`);
  await writePlugin(dir, id, probes, hosts);
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
  if (Object.keys(files).length) await writePlugin(dir, id, probes, hosts);
  return install(hub.w, dir);
}

export interface Runner { host: string; url: string; posts: () => number; capabilities: string[] }
export async function startRunner(capabilities: string[], still: Buffer): Promise<Runner> {
  let posts = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d: Buffer) => (body += d.toString('utf8')));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities })); return; }
      if (req.method === 'POST') { posts++; res.end(JSON.stringify({ outputs: { still: still.toString('base64') } })); return; }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as net.AddressInfo).port;
  return { host: `127.0.0.1:${port}`, url: `http://127.0.0.1:${port}`, posts: () => posts, capabilities };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array): number => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}
export interface Image { width: number; height: number; data: Uint8Array }
export function encodePng(img: Image): Buffer {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(img.width, 0); ihdr.writeUInt32BE(img.height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(img.height * (img.width * 4 + 1));
  for (let y = 0; y < img.height; y++) Buffer.from(img.data.buffer, img.data.byteOffset + y * img.width * 4, img.width * 4).copy(raw, y * (img.width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function solidPng(width: number, height: number, rgba: [number, number, number, number]): Buffer {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set(rgba, i * 4);
  return encodePng({ width, height, data });
}
export function decodePng(bytes: Buffer): Image {
  let at = 8; let width = 0; let height = 0; let channels = 0; const idat: Buffer[] = [];
  while (at + 8 <= bytes.length) {
    const len = bytes.readUInt32BE(at); const type = bytes.toString('latin1', at + 4, at + 8); const data = bytes.subarray(at + 8, at + 8 + len);
    at += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0 || ![2, 6].includes(data[9]!)) throw Error(`a PNG of depth ${data[8]}, colour ${data[9]}, interlace ${data[12]}`);
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  const raw = inflateSync(Buffer.concat(idat)); const stride = width * channels;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= channels ? rows[y * stride + x - channels]! : 0; const b = y ? rows[(y - 1) * stride + x]! : 0; const c = x >= channels && y ? rows[(y - 1) * stride + x - channels]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      rows[y * stride + x] = (v + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]!) & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) { for (let k = 0; k < 3; k++) data[i * 4 + k] = rows[i * channels + k]!; data[i * 4 + 3] = channels === 4 ? rows[i * channels + 3]! : 255; }
  return { width, height, data };
}

export function runShow(bin: string, scenario: Line, what: string): Line[] {
  const r = execShow(bin, scenario);
  expect(r.code, `deep-show run (${what}) exits 0; stdout ${r.stdout.slice(0, 1500)}; stderr ${r.stderr.slice(-2000)}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-show run (${what}): one answer line`).toBe(1);
  const answer = parse(lines[0]!) ?? {};
  expect(answer.ok, `deep-show run (${what}) answers the scenario ok: ${show(answer, 2000)}`).toBe(true);
  const replies = Array.isArray(answer.replies) ? (answer.replies as Line[]) : [];
  expect(replies.length, `deep-show run (${what}): one reply per call`).toBe((scenario.calls as Line[]).length);
  return replies;
}
function execShow(bin: string, scenario: Line): Ran {
  try {
    const stdout = execFileSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'pipe'] });
    return { code: 0, stdout, stderr: '' };
  } catch (e) {
    const x = e as { status?: number | null; stdout?: string; stderr?: string };
    return { code: x.status ?? null, stdout: String(x.stdout ?? ''), stderr: String(x.stderr ?? message(e)) };
  }
}
export function putEvidence(root: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}
export const SESSION = 'sess-alpha';
export const SESSIONS: Line = { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: asset jobs', process: { pid: 4100, start: 1_000 } } };
export const PROCESSES: Line[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }, { pid: 3002, ppid: 3000, start: 3_000 }];
export const YOU_PEER: Line = { pid: 3002, start: 3_000 };
export const LICENSE: Line = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #444 acceptance tests' };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB444D', n);

export function shading(bin: string, meshBytes: Buffer, check: Line, what: string): Line {
  const evidence = tempDir();
  const sha = putEvidence(evidence, meshBytes);
  const doc = docId(1);
  const document = {
    format: 1, profile: 'scene', title: 'Asset check', description: 'One remesh output, held to geometry.shading.', size: [480, 360],
    requires: { modules: { scene3d: '^1' } }, layers: { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } },
    items: { asset: { id: 'asset', kind: 'mesh.asset@1', name: 'Asset', order: 'a0', layer: 'you-main', params: { sha256: sha, node: 0, paint: { fill: { role: 'accent' } } } } },
  };
  const claim = `claim:${ulid('01JB444C', 1)}`;
  const req = `req:${ulid('01JB444Q', 1)}`;
  const [v] = runShow(bin, {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [doc]: { panel: 'main', document } }, claims: { [claim]: { session: SESSION, deliverables: [doc], requirements: [{ id: req, check: { kind: 'geometry.shading', ...check } }] } },
    calls: [{ call: 'verdict', claim }],
  }, what);
  const row = (Array.isArray(v!.requirements) ? (v!.requirements as Line[]) : []).find((r) => r.id === req);
  const reading = (Array.isArray(row?.results) ? (row!.results as Line[]) : []).find((r) => r.item === 'asset');
  if (!reading) return expect.fail(`${what}: geometry.shading gave no reading for the asset: ${show(row ?? v, 1500)}`);
  return reading;
}

export function numberAt(reading: Line, path: string, what: string): number {
  let at: unknown = reading;
  for (const key of path.split('.')) at = isObject(at) ? at[key] : undefined;
  if (typeof at !== 'number' || !Number.isFinite(at)) return expect.fail(`${what}: geometry.shading's ${path} is ${show(at ?? null, 200)}, not a number`);
  return at;
}

export const PROOF_DIR = join(tmpdir(), 'deep-444-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}

export function mentionsDepthMm(text: string, mm: number, tolerance = 0.5): boolean {
  for (const [, n, unit] of text.matchAll(/(\d+(?:\.\d+)?(?:e-?\d+)?)\s*(mm|m)\b/g)) {
    const value = unit === 'mm' ? Number(n) : Number(n) * 1000;
    if (Math.abs(value - mm) <= tolerance) return true;
  }
  return false;
}

export const glbOf = glb;
