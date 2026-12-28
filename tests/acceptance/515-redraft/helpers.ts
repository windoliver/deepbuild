import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { WIDTH, HEIGHT, sha256, type LayerName } from './fixtures.ts';

export { sha256 };
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const HERE = fileURLToPath(new URL('./', import.meta.url));
export const TIMEOUT = 1_800_000;

export const AC = { 1: 'AC1 #515.1308d498', 2: 'AC2 #515.7ada2a84', 3: 'AC3 #515.d4d3609f' } as const;

export type Line = { [key: string]: any };
export const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
export const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh515-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
function until(done: () => boolean, ms: number, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const bound = setTimeout(() => { clearImmediate(tick); reject(Error(what)); }, ms);
    let tick: NodeJS.Immediate;
    const look = () => { if (done()) { clearTimeout(bound); resolve(); } else tick = setImmediate(look); };
    tick = setImmediate(look);
  });
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { void 0; }
  await until(() => ![...owned].some(alive), 3000, 'still running').catch(() => undefined);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { void 0; }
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
export const said = (r: Ran | null): string => (r ? `${r.stdout}\n${r.stderr}` : 'no run');
function run(args: readonly string[], home: string, cwd: string): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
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

interface HubProc { pid: number; socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProc> {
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
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
}
async function control(w: World, method: string, params: Line, timeoutMs = 60_000): Promise<Line> {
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
export async function events(w: World): Promise<Line[]> {
  const all: Line[] = [];
  for (let from = 0; ;) {
    const reply = await control(w, 'events.read', { after: from, limit: 1000 });
    if (reply.error) throw Error(`BLOCKED: events.read was refused: ${show(reply.error)}`);
    const page = (reply.result?.events ?? []) as Line[];
    all.push(...page);
    if (page.length < 1000) return all;
    from = page[page.length - 1]!.log_pos;
  }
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
        const at = this.lines.findIndex((l) => parse(l)?.id === id);
        if (at >= 0) { clearTimeout(timer); this.wakers.delete(check); resolve(parse(this.lines.splice(at, 1)[0]!)!); }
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-515', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}
async function tool(w: World, name: string, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name, arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}
const job = (w: World, args: Line): Promise<Outcome> => tool(w, 'deep_job', args);

export const IMPORT_PACKAGE = join(REPO, 'packages', 'jobs', 'import');
export const KIND = 'import';
const TOOL_NAME = /^tilemap[a-z0-9_-]*@\d+\.\d+\.\d+$/;

export interface World {
  tmp: string; home: string; work: string; hub: HubProc; mcp: Mcp;
  evidence: string;
  tool: string;
}
async function toolsOf(w: Omit<World, 'tool'>): Promise<string[] | string> {
  let listed: Outcome;
  try { listed = await job(w as World, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${first(message(e))}; this is not a pass`; }
  const kinds = Array.isArray(listed.value['kinds']) ? (listed.value['kinds'] as Line[]) : [];
  const kind = kinds.find((k) => k['kind'] === KIND);
  if (!kind) return `deep_job lists no kind ${KIND}: ${listed.text.slice(0, 600)}`;
  return (Array.isArray(kind['tools']) ? kind['tools'] : []).filter(isObj).map((t) => String(t['tool']));
}
export async function openWorld(): Promise<World | string> {
  if (!existsSync(join(REPO, 'target', 'debug', 'deep-hook'))) return 'BLOCKED: no deep-hook is built (README, Run them); the hub won\'t start without it; this is not a pass';
  let w: Omit<World, 'tool'> | undefined;
  let why = '';
  for (let attempt = 0; attempt < 3 && !w; attempt++) {
    try {
      const tmp = tempDir();
      const home = join(tmp, 'h');
      const work = join(tmp, 'work');
      mkdirSync(home);
      mkdirSync(work);
      writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
      const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
      const mcp = await startMcp(home, work);
      w = { tmp, home, work, hub, mcp, evidence: join(home, '.deepbuild', 'evidence') };
    } catch (e) { why = first(message(e)); }
  }
  if (!w) return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`;
  const ran = await run(['install', IMPORT_PACKAGE], w.home, w.work);
  if (ran.code !== 0) return `BLOCKED: deep install packages/jobs/import didn't load it: exit ${String(ran.code)}: ${said(ran).trim().slice(-1200)}; this is not a pass`;
  const tools = await toolsOf(w);
  if (typeof tools === 'string') return tools;
  const mine = tools.filter((t) => TOOL_NAME.test(t));
  if (mine.length !== 1) return `the kind ${KIND} lists ${mine.length} tools whose name starts tilemap, not one (README: The surface under test); its tools: ${tools.join(', ') || 'none'}`;
  return { ...w, tool: mine[0]! };
}

export interface Ran2 { outcome: Outcome; ms: number }
export const paramsFor = (images: Record<string, Buffer>): Line => ({ from: 'tilemap', images: Object.fromEntries(Object.entries(images).map(([n, b]) => [n, sha256(b)])) });
export async function runMap(w: World, map: { name: string; bytes: Buffer }, images: Record<string, Buffer>, toolName = w.tool): Promise<Ran2 | string> {
  const dir = join(w.work, `run-${sha256([map.bytes, ...Object.values(images)].map((b) => sha256(b)).join()).slice(0, 12)}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, map.name), map.bytes);
  for (const [name, bytes] of Object.entries(images)) writeFileSync(join(dir, name), bytes);
  const inputs = [{ name: 'file', path: join(dir, map.name) }, ...Object.keys(images).map((i) => ({ name: 'image', path: join(dir, i) }))];
  const t0 = performance.now();
  try {
    const outcome = await job(w, { op: 'run', kind: KIND, tool: toolName, params: JSON.stringify(paramsFor(images)), inputs });
    return { outcome, ms: performance.now() - t0 };
  } catch (e) {
    return `BLOCKED: the run gave no reply: ${first(message(e))}; this is not a pass`;
  }
}
export const done = (o: Outcome): boolean => !o.isError && o.value.status === 'done';
export function outputsOf(o: Outcome): Record<string, string> {
  const outputs = isObj(o.value['outputs']) ? (o.value['outputs'] as Line) : {};
  return Object.fromEntries(Object.entries(outputs).map(([n, v]) => [n, isObj(v) && typeof v['sha256'] === 'string' ? v['sha256'] : '']));
}
export function stored(w: World, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
export function kept(w: World): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (lstatSync(path).isDirectory()) walk(path);
      else out.push(relative(w.evidence, path));
    }
  };
  walk(w.evidence);
  return out.sort();
}
export function jsonOutput(w: World, o: Outcome, name: string): Line | string {
  if (!done(o)) return `the import isn't done: ${o.text.slice(0, 900)}`;
  const sha = outputsOf(o)[name];
  if (!sha) return `the import wrote no output named ${name}: outputs ${show(o.value['outputs'], 400)}`;
  const bytes = stored(w, sha);
  if (!bytes) return `the evidence store holds no ${name} ${sha}`;
  return parse(bytes.toString('utf8')) ?? `the output ${name} isn't a JSON object`;
}

function cellsFromText(text: string): { header: string[]; rows: string[][] } {
  const lines = text.split('\n').map((l) => l.replace(/\r$/, '')).filter((l) => l.trim() !== '');
  if (lines[0]?.trim().startsWith('{')) {
    const objects = lines.map((l) => parse(l) ?? {});
    const header: string[] = [];
    for (const o of objects) for (const k of Object.keys(o)) if (!header.includes(k)) header.push(k);
    return { header, rows: objects.map((o) => header.map((h) => (o[h] === undefined || o[h] === null ? '' : String(o[h])))) };
  }
  const [head, ...rest] = lines.map((l) => l.split(','));
  return { header: head ?? [], rows: rest };
}
export function readGrid(bytes: Buffer, w = WIDTH, h = HEIGHT): number[][] | string {
  const { header, rows } = cellsFromText(bytes.toString('utf8'));
  const at = ['cx', 'cy', 'cell'].map((c) => header.indexOf(c));
  if (at.some((i) => i < 0)) return `the layer's table has the columns ${show(header)}, not cx, cy and cell`;
  const out = Array.from({ length: h }, () => Array.from({ length: w }, () => 0));
  const seen = new Set<string>();
  for (const [n, r] of rows.entries()) {
    const [cx, cy, cell] = at.map((i) => r[i] ?? '');
    if (![cx, cy, cell].every((v) => /^-?\d+$/.test(v!))) return `the table's row ${n + 1} isn't three whole numbers: ${show(r, 200)}`;
    const [x, y, v] = [Number(cx), Number(cy), Number(cell)];
    if (x < 0 || x >= w || y < 0 || y >= h) return `the table's row ${n + 1} is outside the ${w} × ${h} map: (${x}, ${y})`;
    if (v < -2147483648 || v > 2147483647) return `the table's row ${n + 1} holds ${v}, which is no i32`;
    if (seen.has(`${x},${y}`)) return `the table holds the cell (${x}, ${y}) twice`;
    seen.add(`${x},${y}`);
    out[y]![x] = v;
  }
  return out;
}
export function layerTables(w: World, o: Outcome): Record<string, { sha256: string | null; bytes: Buffer }> | string {
  const index = jsonOutput(w, o, 'tables');
  if (typeof index === 'string') return index;
  const out: Record<string, { sha256: string | null; bytes: Buffer }> = {};
  for (const [layer, entry] of Object.entries(index)) {
    if (typeof entry === 'string' && /^[0-9a-f]{64}$/.test(entry)) {
      const bytes = stored(w, entry);
      if (!bytes) return `the evidence store holds no table ${entry} for the layer ${layer}`;
      out[layer] = { sha256: entry, bytes };
    } else if (typeof entry === 'string') out[layer] = { sha256: null, bytes: Buffer.from(entry, 'utf8') };
    else return `the tables output gives the layer ${layer} as ${show(entry, 100)}, neither a SHA-256 nor a table's text`;
  }
  return out;
}
export function firstCellDiff(got: number[][], want: number[][], layer: string): string {
  for (let y = 0; y < want.length; y++) for (let x = 0; x < want[y]!.length; x++) {
    if (got[y]?.[x] !== want[y]![x]) return `${layer} (${x}, ${y}) reads ${String(got[y]?.[x])} where the fixture's table holds ${want[y]![x]}`;
  }
  return '';
}
export function refusalOf(o: Outcome): { refused: boolean; reason: string; outputs: number } {
  const reason = typeof o.value['reason'] === 'string' ? o.value['reason'] : o.isError ? o.text : '';
  const status = o.value['status'];
  return { refused: o.isError || status === 'refused' || status === 'failed', reason, outputs: Object.keys(outputsOf(o)).length };
}
export const word = (text: string, w: string | number): boolean => new RegExp(`(^|[^0-9A-Za-z_])${String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^0-9A-Za-z_]|$)`).test(text);
export function namesCell(text: string, layer: LayerName, cx: number, cy: number, width = WIDTH): boolean {
  return word(text, layer) && ((word(text, cx) && word(text, cy)) || word(text, cy * width + cx));
}

export type PlantName = 'drops_flip_bits' | 'drops_script_issue' | 'waits_past_budget';
const PLANTED_TOOL: Record<PlantName | 'as_is', string> = {
  drops_flip_bits: 'drops-flip-bits@1.0.0', drops_script_issue: 'drops-script-issue@1.0.0', waits_past_budget: 'waits-past-budget@1.0.0', as_is: 'runs-as-is@1.0.0',
};
interface Registered { kind: string; descriptor: Line }
async function rightTool(): Promise<Registered | string> {
  const tools: Registered[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, descriptor: unknown) => { tools.push({ kind: String(kind), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
      return async () => undefined;
    },
  });
  try {
    const plugin = await import(pathToFileURL(join(IMPORT_PACKAGE, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
    if (typeof plugin.default !== 'function') return 'packages/jobs/import/index.ts has no default export';
    await plugin.default(deep);
  } catch (e) { return `packages/jobs/import/index.ts couldn't register its tools: ${first(message(e))}`; }
  const mine = tools.filter((t) => t.kind === KIND && TOOL_NAME.test(String(t.descriptor['tool'])));
  if (mine.length !== 1) return `the import plug-in registers ${mine.length} tilemap tools, not one`;
  const runs = mine[0]!.descriptor['run'];
  if (!isObj(runs) || typeof runs['dir'] !== 'string' || typeof runs['entry'] !== 'string') return `the tilemap tool doesn't run as its own files (run {dir, entry}): ${show(runs, 200)}`;
  return mine[0]!;
}
const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
function plantedPlugin(dir: string, right: Registered, name: PlantName | 'as_is'): void {
  const runs = right.descriptor['run'] as Line;
  const folder = join(dir, String(runs['dir']));
  mkdirSync(dir, { recursive: true });
  cpSync(join(IMPORT_PACKAGE, String(runs['dir'])), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-515-plant.mjs'), readFileSync(join(HERE, 'plant', 'plant.mjs.fixture')));
  writeFileSync(join(folder, 'deep-515-plan.json'), `${JSON.stringify({ entry: runs['entry'], plant: name === 'as_is' ? null : name })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  const descriptor = { ...right.descriptor, tool: PLANTED_TOOL[name], run: { ...runs, entry: 'deep-515-plant.mjs' } };
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor }, null, 2)}\n`);
  const manifest: Line = { id: `test/${PLANTED_TOOL[name].split('@')[0]!}`, version: '1.0.0', digest: 'd1:0', job_tools: [{ kind: KIND, tool: PLANTED_TOOL[name] }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest['digest'] = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
export interface Planted { problem: string; tool: string; asIs: string; control: Ran | null; controlListed: boolean; install: Ran | null; listed: string[] }
export async function plant(w: World, name: PlantName): Promise<Planted> {
  const out: Planted = { problem: '', tool: PLANTED_TOOL[name], asIs: PLANTED_TOOL.as_is, control: null, controlListed: false, install: null, listed: [] };
  const right = await rightTool();
  if (typeof right === 'string') return { ...out, problem: right };
  const add = async (which: PlantName | 'as_is'): Promise<Ran | string> => {
    try {
      const dir = join(w.tmp, `planted-${which}`);
      if (existsSync(dir)) return { code: 0, stdout: 'installed already', stderr: '' };
      plantedPlugin(dir, right, which);
      return await run(['install', dir], w.home, w.work);
    } catch (e) { return `BLOCKED: the plug-in of ${PLANTED_TOOL[which]} couldn't be made or installed: ${first(message(e))}; this is not a pass`; }
  };
  const control = await add('as_is');
  if (typeof control === 'string') return { ...out, problem: control };
  out.control = control;
  const after = await toolsOf(w);
  out.controlListed = typeof after !== 'string' && after.includes(out.asIs);
  const planted = await add(name);
  if (typeof planted === 'string') return { ...out, problem: planted };
  out.install = planted;
  const tools = await toolsOf(w);
  if (typeof tools === 'string') return { ...out, problem: tools };
  out.listed = tools;
  return out;
}

export function renderBin(): string {
  const bin = join(REPO, 'target', 'debug', 'deep-canvas-render');
  return existsSync(bin) ? bin : '';
}
export function check(w: World, doc: Line): Line | string {
  const bin = renderBin();
  if (!bin) return 'BLOCKED: no deep-canvas-render is built (README, Run them); this is not a pass';
  const r = spawnSync(bin, ['check'], { cwd: REPO, input: `${JSON.stringify({ doc, look: 'clean', evidence: w.evidence })}\n`, encoding: 'utf8', maxBuffer: 256 << 20, timeout: 600_000, killSignal: 'SIGKILL' });
  if (r.error) return `BLOCKED: deep-canvas-render check couldn't run: ${r.error.message}`;
  const reply = parse((r.stdout ?? '').trim().split('\n')[0] ?? '');
  return reply ?? `deep-canvas-render check answered no JSON: exit ${String(r.status)}, ${(r.stdout ?? '').slice(0, 400)} ${(r.stderr ?? '').slice(-400)}`;
}
export function fragmentDoc(fragment: Line, id = 'tilemap-515'): Line {
  const items = isObj(fragment['items']) ? (fragment['items'] as Line) : {};
  return {
    format: 1, id, profile: 'film', title: 'An imported tile map', description: 'The tile map import\'s fragment, laid in a document of its own.',
    size: [WIDTH * 16, HEIGHT * 16], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    assets: isObj(fragment['assets']) ? fragment['assets'] : {},
    items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { ...(v as Line), layer: 'main' }])),
  };
}
export function errorsOf(reply: Line): Line[] {
  return (Array.isArray(reply['issues']) ? (reply['issues'] as Line[]) : []).filter((i) => i['severity'] === 'error');
}

export async function judgeOnce(ms: number, limit: number): Promise<{ status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; reason: string }> {
  const bench = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { fingerprint(): Line; references: Line[] };
  const machine = bench.fingerprint();
  const load = loadavg()[0]!;
  const cores = availableParallelism();
  const reading = `one reading: ${Math.round(ms)} ms against ${limit} ms, load ${load.toFixed(1)} on ${cores} cores, ${String(machine['model'])} (${String(machine['chip'])}), power ${String(machine['power'])}, Low Power Mode ${String(machine['lowPowerMode'])}, thermal ${String(machine['thermalState'])}`;
  const reference = bench.references.some((r) => r['model'] === machine['model'] && r['chip'] === machine['chip'] && r['memoryBytes'] === machine['memoryBytes']);
  const fit = machine['power'] === 'ac' && machine['lowPowerMode'] === false && machine['thermalState'] === 'nominal';
  if (!reference || !fit || !(load <= cores)) return { status: 'INCONCLUSIVE', reason: `INCONCLUSIVE: ${reading}; not a fit reference Mac at a load under its cores, so this is a reading, not a budget result` };
  return ms <= limit ? { status: 'PASS', reason: reading } : { status: 'FAIL', reason: `${reading}: over the budget` };
}
