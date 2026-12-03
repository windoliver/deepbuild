import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { captureOf, decodePng, reuseCaptures, tilesASide, type Image } from './fixtures/planted/atlas.mjs';
import { glb, silhouette, tree, type Mesh } from './tree.ts';

export { captureOf, decodePng, reuseCaptures, tilesASide, type Image };

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
const HERE = fileURLToPath(new URL('./', import.meta.url));
const FIXTURES = join(HERE, 'fixtures');

export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #1915.7accbb44';
export const KIND = 'impostor';
export const CHECK = 'impostor.coverage';
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const VIEWS = 16;
export const SIZE = 2048;
export const BELOW_PX = 512;
export const CAPTURES = 4;
export const TOLERANCE = 0.02;
export const PARAMS = { views: VIEWS, size: SIZE, maps: ['base_color'] };
export const PLANTED = 'four-views@1.0.0';

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
export const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1915-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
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

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs?: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? TIMEOUT);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

const targetDir = (): string => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
let hookBuilt: Promise<string> | undefined;

export async function deepHook(): Promise<{ path: string } | string> {
  const path = join(targetDir(), 'debug', 'deep-hook');
  if (existsSync(path)) return { path };
  hookBuilt ??= runProgram(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '1440', '--', join(REPO, 'scripts/lease'), 'cargo', 'build', '--locked', '-p', 'deep-hook'], {
    cwd: REPO,
    env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0', DEEP_LEASE_WAIT: '1440' },
    timeoutMs: 1440 * 60_000,
  }).then((r) => (r.code === 0 ? '' : `BLOCKED: cargo build --locked -p deep-hook (through scripts/throttle.mjs build) exits ${String(r.code)}: ${r.stderr.slice(-2500)}; this is not a pass`));
  const error = await hookBuilt;
  if (error) return error;
  return existsSync(path) ? { path } : `BLOCKED: cargo built deep-hook and ${path} isn't there; this is not a pass`;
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

async function events(w: World, after = 0): Promise<Line[]> {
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
async function lastPos(w: World): Promise<number> {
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
async function startMcp(home: string, cwd: string, env: Record<string, string>): Promise<Mcp> {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: childEnv(home, env), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1915', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; project: string; hub: HubProcess; mcp: Mcp; env: Record<string, string> }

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
      const mcp = await startMcp(home, project, {});
      return { tmp, home, project, hub, mcp, env: {} };
    } catch (e) { why = first(message(e)); }
  }
  return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`;
}

const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home, w.env), timeoutMs: 1_800_000 });

export async function job(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

async function toolsOf(w: World): Promise<Line[] | string> {
  let listed: Outcome;
  try { listed = await job(w, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${first(message(e))}; this is not a pass`; }
  if (listed.isError || !Array.isArray(listed.value.kinds)) return `deep_job {op: list} gave no kinds: ${listed.text.slice(0, 900)}`;
  const k = (listed.value.kinds as Line[]).find((x) => x.kind === KIND);
  if (!k) return `deep_job lists no kind ${KIND}; it lists ${(listed.value.kinds as Line[]).map((x) => String(x.kind)).join(', ') || 'none'}`;
  return Array.isArray(k.tools) ? (k.tools as Line[]) : [];
}

export interface Run { outcome: Outcome; started: number }
async function counted(w: World, call: () => Promise<Outcome>): Promise<Run> {
  const before = await lastPos(w);
  const outcome = await call();
  await sleep(500);
  const started = (await events(w, before)).filter((e) => e.kind === 'process.starting').length;
  return { outcome, started };
}

export interface Hub { w: World; tool: string; evidence: string; mesh: Mesh; glbPath: string; glbSha: string }

export function manifestTool(): string {
  const file = join(PLUGIN, 'deepbuild.json');
  if (!existsSync(file)) return '';
  const manifest = parse(readFileSync(file, 'utf8')) ?? {};
  const mine = (Array.isArray(manifest.job_tools) ? (manifest.job_tools as Line[]) : []).filter((t) => t.kind === KIND).map((t) => String(t.tool));
  return mine.length === 1 ? mine[0]! : mine.join(', ');
}

let opened: Promise<Hub | string> | undefined;
export function openHub(): Promise<Hub | string> {
  opened ??= (async () => {
    const w = await openWorld();
    if (typeof w === 'string') return w;
    const ran = await install(w, PLUGIN);
    if (ran.code !== 0) return `BLOCKED: deep install packages/jobs/asset-tools didn't load it: ${shown(ran)}; this is not a pass`;
    const tools = await toolsOf(w);
    if (typeof tools === 'string') return tools;
    const tool = manifestTool();
    if (!/^impostor[a-z0-9_-]*@\d+\.\d+\.\d+$/.test(tool)) return `packages/jobs/asset-tools/deepbuild.json lists ${tool ? `the tools ${tool}` : 'no tool'} for the job kind ${KIND} in job_tools, not one tool named impostor…@<version> (README: The surface under test)`;
    if (!tools.some((t) => t.tool === tool)) return `deep_job lists ${KIND} without its tool ${tool}; it lists ${tools.map((t) => String(t.tool)).join(', ') || 'no tool'}`;
    const mesh = tree();
    const bytes = glb(mesh);
    const glbPath = join(w.tmp, 'tree.glb');
    writeFileSync(glbPath, bytes);
    return { w, tool, evidence: join(w.home, '.deepbuild', 'evidence'), mesh, glbPath, glbSha: sha256(bytes) };
  })();
  return opened;
}

export async function impostor(hub: Hub, tool = hub.tool): Promise<Run | string> {
  try {
    return await counted(hub.w, () => job(hub.w, { op: 'run', kind: KIND, tool, params: JSON.stringify(PARAMS), inputs: [{ name: 'mesh', sha256: null, path: hub.glbPath }] }));
  } catch (e) {
    return `BLOCKED: the ${KIND} run on ${tool} gave no reply: ${first(message(e))}; this is not a pass`;
  }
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

export interface Done { run: Run; outputs: Record<string, string>; atlas: Image }
export function doneOf(hub: Hub, run: Run | string, what: string): Done | string {
  if (typeof run === 'string') return run;
  const o = run.outcome;
  if (o.isError || statusOf(o) !== 'done') return `${what} isn't done: ${o.text.slice(0, 1500)}`;
  const outputs = outputsOf(o);
  const bytes = stored(hub, outputs.atlas ?? '');
  if (!bytes) return `${what} is done, and the hub's evidence store holds no atlas under outputs.atlas.sha256 (${show(o.value.outputs, 400)})`;
  if (sha256(bytes) !== outputs.atlas) return `the evidence store's file under ${outputs.atlas} hashes to ${sha256(bytes)}`;
  try { return { run, outputs, atlas: decodePng(bytes) }; } catch (e) { return `${what}'s atlas isn't the RGBA PNG the README names: ${first(message(e))}`; }
}

export interface ViewJudged { view: number; degrees: number; silhouette: number; mismatched: number; share: number }

function mismatched(want: Uint8Array, got: Uint8Array, side: number): number {
  let n = 0;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const v = want[y * side + x]!;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [yy, xx] = [y + dy, x + dx];
          if (yy >= 0 && xx >= 0 && yy < side && xx < side && got[yy * side + xx] === v) { near = true; break; }
        }
      }
      if (!near) n++;
    }
  }
  return n;
}

export function coverage(mesh: Mesh, atlas: Image): ViewJudged[] | string {
  if (atlas.width !== SIZE || atlas.height !== SIZE) return `the atlas is ${atlas.width}×${atlas.height}, not ${SIZE}×${SIZE}`;
  const n = tilesASide(VIEWS);
  const tile = SIZE / n;
  return Array.from({ length: VIEWS }, (_, view) => {
    const want = silhouette(mesh, view, VIEWS, BELOW_PX, tile);
    const got = new Uint8Array(tile * tile);
    const [ox, oy] = [(view % n) * tile, Math.floor(view / n) * tile];
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) got[y * tile + x] = atlas.data[((oy + y) * SIZE + ox + x) * 4 + 3]! >= 128 ? 1 : 0;
    const area = want.reduce((s, v) => s + v, 0);
    const off = mismatched(want, got, tile) + mismatched(got, want, tile);
    return { view, degrees: (360 * view) / VIEWS, silhouette: area, mismatched: off, share: off / Math.max(area, 1) };
  });
}
export const wrongViews = (judged: ViewJudged[]): number[] => judged.filter((j) => j.share > TOLERANCE).map((j) => j.view);

export function viewsNamed(reason: string): number[] {
  const named = new Set<number>();
  for (const [, list] of reason.matchAll(/\bviews?\s+(\d+(?:\s*(?:,|and|&)\s*\d+)*)/gi)) for (const n of list!.match(/\d+/g) ?? []) named.add(Number(n));
  for (const [, degrees] of reason.matchAll(/(\d+(?:\.\d+)?)\s*°/g)) {
    const view = (Number(degrees) * VIEWS) / 360;
    if (Number.isInteger(view)) named.add(view);
  }
  return [...named].sort((a, b) => a - b);
}

interface Registered { kind: string; descriptor: Line }
async function rightTool(tool: string): Promise<Registered | string> {
  const tools: Registered[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, descriptor: unknown) => { tools.push({ kind: String(kind), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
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
  const right = tools.find((t) => t.kind === KIND && t.descriptor.tool === tool);
  if (!right) return `packages/jobs/asset-tools registers no tool ${tool} for ${KIND}; it registers ${tools.map((t) => `${t.kind}: ${String(t.descriptor.tool)}`).join(', ') || 'none'}`;
  const run = right.descriptor.run;
  if (!isObject(run) || typeof run.dir !== 'string' || typeof run.entry !== 'string') return `${tool} doesn't run as its own files (run {dir, entry}), so no planted tool can run it: ${show(run, 200)}`;
  return right;
}

async function plantedPlugin(dir: string, right: Registered, mesh: string): Promise<void> {
  const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as { packageDigest: (dir: string) => string };
  const run = right.descriptor.run as Line;
  const tool = join(dir, String(run.dir));
  mkdirSync(dir, { recursive: true });
  cpSync(join(PLUGIN, String(run.dir)), tool, { recursive: true });
  writeFileSync(join(tool, 'deep-1915-tool.mjs'), readFileSync(join(FIXTURES, 'planted', 'tool.mjs.fixture')));
  writeFileSync(join(tool, 'deep-1915-atlas.mjs'), readFileSync(join(FIXTURES, 'planted', 'atlas.mjs')));
  writeFileSync(join(tool, 'deep-1915-plan.json'), `${JSON.stringify({ entry: run.entry, views: VIEWS, captures: CAPTURES, mesh })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(FIXTURES, 'planted', 'index.ts.fixture')));
  const descriptor = { ...right.descriptor, tool: PLANTED, run: { ...run, entry: 'deep-1915-tool.mjs' } };
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor }, null, 2)}\n`);
  const manifest: Line = {
    id: `test/${PLANTED.split('@')[0]!}`, version: '1.0.0', digest: 'd1:0000000000000000000000000000000000000000000000000000000000000000',
    job_tools: [{ kind: KIND, tool: PLANTED }], requires: { preview: ['deep.registerJobTool'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

export async function installPlanted(hub: Hub): Promise<string | { tool: string }> {
  const right = await rightTool(hub.tool);
  if (typeof right === 'string') return right;
  const dir = join(hub.w.tmp, 'planted-four-views');
  try { await plantedPlugin(dir, right, hub.glbSha); } catch (e) { return `BLOCKED: the plug-in of ${PLANTED} couldn't be made: ${first(message(e))}; this is not a pass`; }
  const ran = await install(hub.w, dir);
  if (ran.code !== 0) return `deep install of the planted ${PLANTED} was refused, so it never reached ${CHECK}; it is the right tool on every input but the 2,000-triangle tree at views 16 (README: The planted impostor): ${shown(ran)}`;
  const tools = await toolsOf(hub.w);
  if (typeof tools === 'string') return tools;
  if (!tools.some((t) => t.tool === PLANTED)) return `deep install of ${PLANTED} exits 0 and deep_job doesn't list it for ${KIND}: ${tools.map((t) => String(t.tool)).join(', ')}`;
  return { tool: PLANTED };
}

export const PROOF_DIR = join(tmpdir(), 'deep-1915-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
