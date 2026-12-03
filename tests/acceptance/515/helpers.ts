import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { mapTmx, missingImageTmx, PRESENT_IMAGE, scriptTmx, sha256, TILES_SOURCE, tilesPng, type LayerName } from './fixtures.ts';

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
export const brief = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);

const made: string[] = [];
export function tempDir(): string {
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
    // deadline: a process that ignores SIGTERM is waited on this long before it is killed.
    const bound = setTimeout(() => { clearImmediate(tick); reject(Error(what)); }, ms);
    let tick: NodeJS.Immediate;
    const look = () => { if (done()) { clearTimeout(bound); resolve(); } else tick = setImmediate(look); };
    tick = setImmediate(look);
  });
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { owned.delete(pid); }
  await until(() => ![...owned].some(alive), 3000, 'still running').catch(() => undefined);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { owned.delete(pid); }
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
export const said = (r: Ran | null): string => (r ? `${r.stdout}\n${r.stderr}` : '');
function run(args: readonly string[], home: string, cwd: string): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a CLI call that hangs is killed after 5 minutes, a failure in place of a hang.
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

interface HubProc { pid: number; socket: string; root: string; child: ChildProcess }
async function startHub(home: string): Promise<HubProc> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: a hub that never says it is ready within 2 minutes didn't start.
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
export async function control(w: World, method: string, params: Line, timeoutMs = 300_000): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a socket call the hub never answers fails at this bound.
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
      // deadline: a call deep mcp never answers fails at this bound.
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
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${brief(init)}`);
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

export interface Fixtures { map: string; tiles: string; script: string; missing: string }
export interface World {
  tmp: string; home: string; work: string; hub: HubProc; mcp: Mcp;
  evidence: string;
  tool: string;
  files: Fixtures;
}
async function toolsOf(w: Omit<World, 'tool' | 'files'>): Promise<string[] | string> {
  let listed: Outcome;
  try { listed = await job(w as World, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${first(message(e))}; this is not a pass`; }
  const kinds = Array.isArray(listed.value['kinds']) ? (listed.value['kinds'] as Line[]) : [];
  const kind = kinds.find((k) => k['kind'] === KIND);
  if (!kind) return `deep_job lists no kind ${KIND}: ${listed.text.slice(0, 600)}`;
  return (Array.isArray(kind['tools']) ? kind['tools'] : []).filter(isObj).map((t) => String(t['tool']));
}
function writeFixtures(dir: string): Fixtures {
  const files: Fixtures = { map: join(dir, 'maps', 'map.tmx'), tiles: join(dir, 'maps', TILES_SOURCE), script: join(dir, 'maps', 'script.tmx'), missing: join(dir, 'iso', 'maps', 'error.tmx') };
  mkdirSync(join(dir, 'maps'), { recursive: true });
  mkdirSync(join(dir, 'iso', 'maps'), { recursive: true });
  writeFileSync(files.map, mapTmx());
  writeFileSync(files.tiles, tilesPng());
  writeFileSync(files.script, scriptTmx());
  writeFileSync(files.missing, missingImageTmx());
  return files;
}
export async function openWorld(): Promise<World | string> {
  if (!existsSync(join(REPO, 'target', 'debug', 'deep-hook'))) return 'BLOCKED: no deep-hook is built (README, Run them); the hub won\'t start without it; this is not a pass';
  let w: Omit<World, 'tool' | 'files'> | undefined;
  let why = '';
  for (let attempt = 0; attempt < 3 && !w; attempt++) {
    try {
      const tmp = tempDir();
      const home = join(tmp, 'h');
      const work = join(tmp, 'work');
      mkdirSync(home);
      mkdirSync(work);
      const hub = await startHub(home);
      const mcp = await startMcp(home, work);
      w = { tmp, home, work, hub, mcp, evidence: join(home, '.deepbuild', 'evidence') };
    } catch (e) { why = first(message(e)); }
  }
  if (!w) return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`;
  const ran = await run(['install', IMPORT_PACKAGE], w.home, w.work);
  if (ran.code !== 0) return `deep install packages/jobs/import didn't load it: exit ${String(ran.code)}: ${said(ran).trim().slice(-1200)}`;
  const tools = await toolsOf(w);
  if (typeof tools === 'string') return tools;
  const mine = tools.filter((t) => TOOL_NAME.test(t));
  if (mine.length !== 1) return `the kind ${KIND} lists ${mine.length} tools whose name starts tilemap, not one (README: The surface under test); its tools: ${tools.join(', ') || 'none'}`;
  return { ...w, tool: mine[0]!, files: writeFixtures(join(w.tmp, 'fx')) };
}

export interface TilemapParams { layers?: LayerName[]; images: string[] }
export interface Timed { outcome: Outcome; ms: number }
export async function runTilemap(w: World, map: string, params: TilemapParams, tilesets: string[], toolName = w.tool): Promise<Timed | string> {
  const inputs = [{ name: 'file', path: map }, ...tilesets.map((path) => ({ name: 'tileset', path }))];
  const t0 = performance.now();
  try {
    const outcome = await job(w, { op: 'run', kind: KIND, tool: toolName, params: JSON.stringify({ from: 'tilemap', ...params }), inputs });
    return { outcome, ms: performance.now() - t0 };
  } catch (e) {
    return `BLOCKED: the run gave no reply: ${first(message(e))}; this is not a pass`;
  }
}
export const importLayer = (w: World, layer: LayerName): Promise<Timed | string> => runTilemap(w, w.files.map, { layers: [layer], images: [TILES_SOURCE] }, [w.files.tiles]);
export const importScript = (w: World): Promise<Timed | string> => runTilemap(w, w.files.script, { layers: ['Ground'], images: [TILES_SOURCE] }, [w.files.tiles]);
export const importMissing = (w: World): Promise<Timed | string> => runTilemap(w, w.files.missing, { layers: ['Ground'], images: [PRESENT_IMAGE] }, [w.files.tiles]);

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
export interface Output { sha256: string; bytes: Buffer }
export function outputOf(w: World, o: Outcome, name: string): Output | string {
  if (!done(o)) return `the import isn't done: ${o.text.slice(0, 900)}`;
  const sha = outputsOf(o)[name];
  if (!sha) return `the import wrote no output named ${name}: outputs ${brief(o.value['outputs'], 400)}`;
  const bytes = stored(w, sha);
  if (!bytes) return `the evidence store holds no ${name} ${sha}`;
  return { sha256: sha, bytes };
}
export function jsonOutput(w: World, o: Outcome, name: string): Line | string {
  const out = outputOf(w, o, name);
  if (typeof out === 'string') return out;
  return parse(out.bytes.toString('utf8')) ?? `the ${name} output isn't one JSON object: ${out.bytes.toString('utf8').slice(0, 300)}`;
}
export function refusalOf(o: Outcome): { stopped: boolean; reason: string; outputs: number } {
  const reason = typeof o.value['reason'] === 'string' ? o.value['reason'] : o.isError ? o.text : '';
  return { stopped: o.isError || o.value['status'] === 'refused' || o.value['status'] === 'failed', reason, outputs: Object.keys(outputsOf(o)).length };
}

export function tableCells(bytes: Buffer): Map<string, number> | string {
  const lines = bytes.toString('utf8').split(/\r?\n/).filter((l) => l !== '');
  const header = (lines.shift() ?? '').split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const [x, y, c] = ['cx', 'cy', 'cell'].map((n) => header.indexOf(n));
  if (x === undefined || y === undefined || c === undefined || x < 0 || y < 0 || c < 0) return `the table's header isn't cx, cy and cell: ${header.join(',')}`;
  const cells = new Map<string, number>();
  for (const line of lines) {
    const row = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
    cells.set(`${row[x]},${row[y]}`, Number(row[c]));
  }
  return cells;
}
export function firstCellDiff(got: Map<string, number>, want: Map<string, number>): string {
  if (got.size !== want.size) return `${got.size} cells, where the fixture has ${want.size}`;
  for (const [cell, value] of want) if (got.get(cell) !== value) return `cell ${cell} is ${String(got.get(cell))}, where the fixture's is ${value}`;
  return '';
}

export const DOC = '01JB0515D00000000000000001';
export const PATCH = '01JB0515P00000000000000001';
export function boardDoc(): Line {
  return {
    format: 1, profile: 'board', title: 'Level board', description: 'One frame a tile map import is shown on by patch.', size: [640, 480],
    items: { frame: { id: 'frame', kind: 'rect@1', name: 'Frame', order: 'a0', params: { box: [0, 0, 640, 480], paint: { fill: { role: 'muted' } } }, at: { pos: [0, 0, 0] } } },
  };
}
export async function showCall(w: World, params: Line): Promise<Line | string> {
  let reply: Line;
  try { reply = await control(w, 'canvas.show', params); } catch (e) { return `BLOCKED: canvas.show gave no answer: ${first(message(e))}; this is not a pass`; }
  if (reply.error) return `canvas.show was refused at the socket: ${brief(reply.error)}`;
  return isObj(reply.result) ? reply.result : `canvas.show answered no result: ${brief(reply)}`;
}
export const showDocument = (w: World, document: Line): Promise<Line | string> => showCall(w, { doc: DOC, document: JSON.stringify(document), include: ['issues'], check: true });
export const showPatch = (w: World, base: number, ops: Line[]): Promise<Line | string> =>
  showCall(w, { doc: DOC, patch: JSON.stringify({ patch: PATCH, doc: DOC, base, reason: 'show the tile map import', ops }), include: ['issues'] });
export async function revisions(w: World): Promise<Line[] | string> {
  let reply: Line;
  try { reply = await control(w, 'canvas.revisions', { doc: DOC }); } catch (e) { return `BLOCKED: canvas.revisions gave no answer: ${first(message(e))}; this is not a pass`; }
  const rows = reply.result?.revisions;
  return Array.isArray(rows) ? (rows as Line[]).map(({ rev, base_rev, writer, hash, state }) => ({ rev, base_rev, writer, hash, state })) : `canvas.revisions answered no rows: ${brief(reply)}`;
}
export function createOps(fragment: Line): Line[] {
  const items = isObj(fragment['items']) ? Object.values(fragment['items'] as Line).filter(isObj) : [];
  return items.map((item) => {
    const { layer: _layer, ...mine } = item;
    return { op: 'create', item: mine };
  });
}
export function atlasSets(fragment: Line): Line[] {
  const items = isObj(fragment['items']) ? Object.values(fragment['items'] as Line).filter(isObj) : [];
  return items.filter((i) => i['kind'] === 'marks@1' && i['params']?.['mark'] === 'image' && isObj(i['params']?.['atlas']));
}

export type PlantName = 'drops_flip_bits';
const PLANTED_TOOL: Record<PlantName | 'as_is', string> = { drops_flip_bits: 'drops-flip-bits@1.0.0', as_is: 'runs-as-is@1.0.0' };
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
  if (!isObj(runs) || typeof runs['dir'] !== 'string' || typeof runs['entry'] !== 'string') return `the tilemap tool doesn't run as its own files (run {dir, entry}): ${brief(runs, 200)}`;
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

export function renderBin(repo = REPO): string {
  const bin = join(repo, 'target', 'debug', 'deep-canvas-render');
  return existsSync(bin) ? bin : '';
}
export interface Checked { reply: Line; ms: number; stdout: string }
export function checkDoc(doc: Line, evidence: string, repo = REPO): Checked | string {
  const bin = renderBin(repo);
  if (!bin) return `BLOCKED: no deep-canvas-render is built in ${repo === REPO ? 'this checkout' : 'the merge base checkout'} (README, Run them); this is not a pass`;
  const t0 = performance.now();
  const r = spawnSync(bin, ['check'], { cwd: repo, input: `${JSON.stringify({ doc, look: 'clean', evidence })}\n`, encoding: 'utf8', maxBuffer: 256 << 20, timeout: 600_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  if (r.error) return `BLOCKED: deep-canvas-render check couldn't run: ${r.error.message}`;
  const stdout = (r.stdout ?? '').trim().split('\n')[0] ?? '';
  const reply = parse(stdout);
  return reply ? { reply, ms, stdout } : `deep-canvas-render check answered no JSON: exit ${String(r.status)}, ${(r.stdout ?? '').slice(0, 400)} ${(r.stderr ?? '').slice(-400)}`;
}
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; reason: string }
export async function judgeOnce(ms: number, limit: number): Promise<Judged> {
  const bench = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { fingerprint(): Line; references: Line[] };
  const machine = bench.fingerprint();
  const load = loadavg()[0]!;
  const cores = availableParallelism();
  const reading = `one reading: ${Math.round(ms)} ms against ${Math.round(limit)} ms, load ${load.toFixed(1)} on ${cores} cores, ${String(machine['model'])} (${String(machine['chip'])}), power ${String(machine['power'])}, Low Power Mode ${String(machine['lowPowerMode'])}, thermal ${String(machine['thermalState'])}`;
  const reference = bench.references.some((r) => r['model'] === machine['model'] && r['chip'] === machine['chip'] && r['memoryBytes'] === machine['memoryBytes']);
  const fit = machine['power'] === 'ac' && machine['lowPowerMode'] === false && machine['thermalState'] === 'nominal';
  if (!reference || !fit || !(load <= cores)) return { status: 'INCONCLUSIVE', reason: `INCONCLUSIVE: ${reading}; not a fit reference Mac at a load under its cores, so this is a reading, not a budget result` };
  return ms <= limit ? { status: 'PASS', reason: reading } : { status: 'FAIL', reason: `${reading}: over the budget` };
}
export function mergeBase(): string {
  const dir = process.env['DEEP_515_BASE'];
  if (!dir) return 'INCONCLUSIVE: no merge base checkout: set DEEP_515_BASE to a checkout of the merge base with its debug deep-canvas-render built (README, Run them); a reading with nothing to compare is not a pass';
  if (!existsSync(join(dir, 'target', 'debug', 'deep-canvas-render'))) return `BLOCKED: the merge base checkout ${dir} has no debug deep-canvas-render built; this is not a pass`;
  return dir;
}
