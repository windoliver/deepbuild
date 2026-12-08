import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const TIMEOUT = 3_600_000;
export const JOBS = join(REPO, 'packages', 'jobs');
export const UNWRAP = join(JOBS, 'unwrap');
export const BAKE = join(JOBS, 'bake');
export const ENGINE = join(JOBS, 'engine');
export const ASSET_TOOLS = join(JOBS, 'asset-tools');
export const ASSET_TOOLS_ID = 'deepbuild/asset-tools';
export const ENGINE_ID = 'deepbuild/engine';

export const AC = { 1: 'AC1 #1916.c362c204', 2: 'AC2 #1916.6c477da2', 3: 'AC3 #1916.cc0f8039' } as const;
export const CRITERION_3 = '#1916.cc0f8039';

export const SET_KINDS = ['unwrap', 'bake', 'simplify', 'tangents', 'pack', 'texture.encode', 'compress', 'convex', 'convert', 'impostor', 'bone_map', 'preview', 'retarget'] as const;
export const OUTSIDE_KINDS = ['convert', 'preview', 'bake.occlusion', 'import.headless'] as const;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const firstLine = (text: string): string => text.split('\n')[0] ?? '';
export const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

export function ok(failure: string, what: string): void {
  expect(failure, what).toBe('');
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1916-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
const servers: http.Server[] = [];
const closers: (() => Promise<void>)[] = [];
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const s of servers.splice(0)) s.close();
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {  }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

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

const targetDir = (): string => join(REPO, 'target');
let building: Promise<unknown> = Promise.resolve();
function cargo(args: string[]): Promise<string> {
  const key = args.join(' ');
  const run = building.then(() => runProgram(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '1440', '--', join(REPO, 'scripts/lease'), 'cargo', ...args], {
    cwd: REPO,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'CARGO_TARGET_DIR')), PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0', DEEP_LEASE_WAIT: '1440' },
    timeoutMs: 1440 * 60_000,
  })).then((r) => (r.code === 0 ? '' : `BLOCKED: cargo ${key} (through scripts/throttle.mjs build) exits ${String(r.code)}: ${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-2500)}; this is not a pass`));
  building = run;
  return run;
}

async function deepHook(): Promise<string> {
  for (const bin of ['deep-hook', 'deep-evidence']) {
    if (existsSync(join(targetDir(), 'debug', bin))) continue;
    const error = await cargo(['build', '--locked', '-p', bin]);
    if (error) return error;
  }
  return '';
}

const shows = new Map<string, Promise<string>>();
export function deepShow(features: string): Promise<string> {
  let built = shows.get(features);
  if (!built) {
    built = cargo(['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', features]).then((error) => {
      if (error) return error;
      const bin = join(tempDir(), 'deep-show');
      copyFileSync(join(targetDir(), 'debug', 'deep-show'), bin);
      return bin;
    });
    shows.set(features, built);
  }
  return built;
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1916', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; project: string; hub: HubProcess; mcp: Mcp; evidence: string }

async function openWorld(): Promise<World | string> {
  if (!existsSync(CLI)) return `BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`;
  const hook = await deepHook();
  if (hook) return hook;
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
      return { tmp, home, project, hub, mcp, evidence: join(home, '.deepbuild', 'evidence') };
    } catch (e) { why = firstLine(message(e)); }
  }
  return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`;
}

export const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

export async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export interface Listed { kind: string; plugin: string; tools: { tool: string; plugin: string }[] }
export async function listed(w: World): Promise<Listed[]> {
  const l = await deepJob(w, { op: 'list' });
  if (l.isError || !Array.isArray(l.value.kinds)) return expect.fail(`deep_job {op: list} gave no kinds: ${l.text.slice(0, 900)}`);
  return (l.value.kinds as Line[]).map((k) => ({ kind: String(k.kind), plugin: String(k.plugin ?? ''), tools: (Array.isArray(k.tools) ? k.tools as Line[] : []).map((t) => ({ tool: String(t.tool), plugin: String(t.plugin ?? '') })) }));
}
export async function toolsOf(w: World, kind: string): Promise<string[]> {
  return (await listed(w)).find((k) => k.kind === kind)?.tools.map((t) => t.tool) ?? [];
}

export const manifestOf = (dir: string): Line => parse(readFileSync(join(dir, 'deepbuild.json'), 'utf8')) ?? {};

const worlds = new Map<string, Promise<World | string>>();
export function setWorld(name: string, packages: readonly string[]): Promise<World | string> {
  let p = worlds.get(name);
  if (!p) {
    p = (async () => {
      const w = await openWorld();
      if (typeof w === 'string') return w;
      for (const folder of packages) {
        const ran = await install(w, folder);
        if (ran.code !== 0) return `BLOCKED: deep install ${folder.slice(REPO.length)} didn't load it: ${shown(ran)}; this is not a pass`;
      }
      return w;
    })();
    worlds.set(name, p);
  }
  return p;
}
export async function worldWith(name: string, packages: readonly string[]): Promise<World> {
  const w = await setWorld(name, packages);
  ok(typeof w === 'string' ? w : '', `a hub with ${packages.map((p) => p.slice(REPO.length)).join(', ')} installed`);
  return w as World;
}

export interface Registered { kind: string; descriptor: Line }
export async function registeredTools(dir: string): Promise<Registered[]> {
  const tools: Registered[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (k: unknown, descriptor: unknown) => { tools.push({ kind: String(k), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(dir, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
  if (typeof plugin.default !== 'function') return expect.fail(`${dir.slice(REPO.length)}/index.ts has no default export to register its tools`);
  await plugin.default(deep);
  return tools;
}

const PROBE_INDEX = [
  "import { readFileSync } from 'node:fs';",
  '',
  'interface Probe { kind: string; descriptor: Record<string, unknown> }',
  "const probes: Probe[] = JSON.parse(readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));",
  '',
  'export default async function (deep: any): Promise<void> {',
  '  for (const probe of probes) await deep.registerJobTool(probe.kind, probe.descriptor);',
  '}',
  '',
].join('\n');

export async function writePlugin(dir: string, manifest: Line, probes: Registered[], files: Record<string, string | Buffer> = {}, copies: Record<string, string> = {}): Promise<void> {
  const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as { packageDigest: (dir: string) => string };
  mkdirSync(dir, { recursive: true });
  for (const [to, from] of Object.entries(copies)) cpSync(from, join(dir, to), { recursive: true });
  writeFileSync(join(dir, 'index.ts'), PROBE_INDEX);
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify(probes, null, 2)}\n`);
  for (const [path, bytes] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), bytes); }
  const full: Line = { digest: `d1:${'0'.repeat(64)}`, requires: { preview: ['deep.registerJobTool'] }, ...manifest };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(full, null, 2)}\n`);
  full.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(full, null, 2)}\n`);
}

export interface Input { name: string; path?: string; sha256?: string }
export interface JobRun { outcome: Outcome; status: string; outputs: Record<string, string>; started: number; kind: string; tool: string }
export async function runJob(w: World, kind: string, tool: string, params: Line, inputs: Input[]): Promise<JobRun> {
  const before = await lastPos(w);
  const outcome = await deepJob(w, {
    op: 'run', kind, tool, params: JSON.stringify(params),
    inputs: inputs.map((i) => (i.path ? { name: i.name, sha256: null, path: i.path } : { name: i.name, sha256: i.sha256 })),
  });
  await sleep(500);
  const started = (await events(w, before)).filter((e) => e.kind === 'process.starting').length;
  const outputs = Object.fromEntries(Object.entries(isObject(outcome.value.outputs) ? outcome.value.outputs as Line : {}).map(([n, o]) => [n, isObject(o) ? String(o.sha256) : '']));
  return { outcome, status: String(outcome.value.status ?? (outcome.isError ? 'error' : '')), outputs, started, kind, tool };
}
export const brief = (r: JobRun): string => `${r.kind} on ${r.tool}: status ${r.status}, ${r.started} processes started; reply ${r.outcome.text.slice(0, 1500)}`;

export function stored(w: World, r: JobRun, name: string): Buffer {
  const sha = r.outputs[name] ?? '';
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  if (!/^[0-9a-f]{64}$/.test(sha) || !existsSync(path)) return expect.fail(`the ${r.kind} run's ${name} (${sha || 'no hash'}) isn't in the hub's evidence store: ${brief(r)}`);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `the stored ${name} hashes to its name`).toBe(sha);
  return bytes;
}

export function writeInput(w: World, name: string, bytes: Uint8Array): { path: string; sha: string } {
  const path = join(w.tmp, name);
  writeFileSync(path, bytes);
  return { path, sha: sha256(bytes) };
}

export type Handler = (body: Line) => Line;
export interface Runner { host: string; url: string; posts: () => Record<string, number> }
export async function startRunner(capabilities: string[], routes: Record<string, Handler>): Promise<Runner> {
  const posts: Record<string, number> = {};
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities })); return; }
      const route = routes[req.url ?? ''];
      if (req.method === 'POST' && route) {
        posts[req.url!] = (posts[req.url!] ?? 0) + 1;
        try { res.end(JSON.stringify(route(parse(Buffer.concat(chunks).toString('utf8')) ?? {}))); } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: message(e) })); }
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as net.AddressInfo).port;
  return { host: `127.0.0.1:${port}`, url: `http://127.0.0.1:${port}`, posts: () => ({ ...posts }) };
}

export async function installRunnerTools(w: World, id: string, runner: Runner, tools: { kind: string; tool: string; path: string; outputs?: string[] }[]): Promise<Ran> {
  const dir = join(w.tmp, `plugin-${id.replace(/\W/g, '-')}`);
  const probes = tools.map((t) => ({ kind: t.kind, descriptor: { tool: t.tool, params: { type: 'object' }, run: { url: `${runner.url}${t.path}` }, needs: [t.tool], ...(t.outputs ? { outputs: t.outputs } : {}), qualification: {} } }));
  await writePlugin(dir, { id, version: '1.0.0', job_tools: tools.map((t) => ({ kind: t.kind, tool: t.tool, host: runner.host })) }, probes);
  return install(w, dir);
}

export interface OffHost { host: Line }
export async function hostWithAssetToolsOff(): Promise<OffHost> {
  const hostEntry = await import('../../../packages/extension-host/src/index.ts') as Line;
  const { openRecord } = await import('../../../packages/record/src/index.ts') as Line;
  const { openAsks } = await import('../../../packages/asks/src/index.ts') as Line;
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts') as Line;
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1916-host-')));
  made.push(dir);
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const m = manifestOf(ASSET_TOOLS);
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, now: Date.now,
    release: [{ id: ASSET_TOOLS_ID, version: String(m.version), digest: hostEntry.packageDigest(ASSET_TOOLS) }],
    replica: async () => ({ ok: false, error: { code: 'refused', message: 'this test\'s hub has no replica' } }),
  }) as Line;
  closers.push(async () => { await host.close().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host.ready();
  await host.install({ from: ASSET_TOOLS, builtBy: null, grant: {} });
  return { host };
}

export function runShow(bin: string, scenario: Line, what: string): Line[] {
  let stdout = '';
  let stderr = '';
  let code: number | null = 0;
  try {
    stdout = execFileSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    const x = e as { status?: number | null; stdout?: string; stderr?: string };
    code = x.status ?? null; stdout = String(x.stdout ?? ''); stderr = String(x.stderr ?? message(e));
  }
  expect(code, `deep-show run (${what}) exits 0; stdout ${stdout.slice(0, 1500)}; stderr ${stderr.slice(-2000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  const answer = parse(lines[0] ?? '') ?? {};
  expect(answer.ok, `deep-show run (${what}) answers the scenario ok: ${show(answer, 2000)}`).toBe(true);
  return Array.isArray(answer.replies) ? (answer.replies as Line[]) : [];
}
export function putEvidence(root: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export function perfTasks(dir = join(REPO, 'benchmarks', 'tasks')): { file: string; task: Line }[] {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, task: parse(readFileSync(join(dir, f), 'utf8')) ?? {} }));
}

export const PROOF_DIR = join(tmpdir(), 'deep-1916-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
