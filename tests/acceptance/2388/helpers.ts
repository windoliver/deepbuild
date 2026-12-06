import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';
import { SHEETS, fixture, isKeyTexel, sha256, sheetPng, texel, type Cells, type Fixture, type SheetName } from './fixtures.ts';

export { sha256 };
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const HERE = fileURLToPath(new URL('./', import.meta.url));
export const TIMEOUT = 1_800_000;

export const AC = {
  1: 'AC1 #2388.9b7c0a82', 2: 'AC2 #2388.a07071a1', 3: 'AC3 #2388.cba06554', 4: 'AC4 #2388.f696d032',
  5: 'AC5 #2388.4478e2d5', 6: 'AC6 #2388.d510d99f', 7: 'AC7 #2388.53497fc1', 8: 'AC8 #2388.d4d3609f',
} as const;

export type Line = { [key: string]: any };
export const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
export const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh2388-'));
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
    const timer = setTimeout(() => child.kill('SIGKILL'), 600_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

interface HubProc { pid: number; root: string; child: ChildProcess }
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
  return { pid: child.pid!, root: join(home, '.deepbuild'), child };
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-2388', version: '0' } });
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

export interface World { tmp: string; home: string; work: string; hub: HubProc; mcp: Mcp; evidence: string; tool: string }
async function toolsOf(w: Omit<World, 'tool'>): Promise<string[] | string> {
  let listed: Outcome;
  try { listed = await job(w as World, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${first(message(e))}; this is not a pass`; }
  const kinds = Array.isArray(listed.value['kinds']) ? (listed.value['kinds'] as Line[]) : [];
  const kind = kinds.find((k) => k['kind'] === KIND);
  if (!kind) return `deep_job lists no kind ${KIND}: ${listed.text.slice(0, 600)}`;
  return (Array.isArray(kind['tools']) ? kind['tools'] : []).filter(isObj).map((t) => String(t['tool']));
}
export async function openWorld(): Promise<World | string> {
  for (const bin of ['deep-hook', 'deep-evidence']) if (!existsSync(join(REPO, 'target', 'debug', bin))) return `BLOCKED: no ${bin} is built (README, Run them); the hub won't run without it; this is not a pass`;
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
  if (mine.length !== 1) return `the kind ${KIND} lists ${mine.length} tools whose name starts tilemap, not one; its tools: ${tools.join(', ') || 'none'}`;
  return { ...w, tool: mine[0]! };
}

export interface Imported { outcome: Outcome; ms: number }
export async function importMap(w: World, f: Fixture, toolName = w.tool): Promise<Imported | string> {
  const map = f.bytes();
  const images = Object.fromEntries(f.images.map((s) => [SHEETS[s].image, sheetPng(s)]));
  const dir = join(w.work, `run-${sha256([map, ...Object.values(images)].map((b) => sha256(b)).join()).slice(0, 12)}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, f.file), map);
  for (const [name, bytes] of Object.entries(images)) writeFileSync(join(dir, name), bytes);
  const inputs = [{ name: 'file', path: join(dir, f.file) }, ...Object.keys(images).map((i) => ({ name: 'image', path: join(dir, i) }))];
  const params = { from: 'tilemap', images: Object.fromEntries(Object.entries(images).map(([n, b]) => [n, sha256(b)])) };
  const t0 = performance.now();
  try {
    const outcome = await job(w, { op: 'run', kind: KIND, tool: toolName, params: JSON.stringify(params), inputs });
    return { outcome, ms: performance.now() - t0 };
  } catch (e) {
    return `BLOCKED: the run gave no reply: ${first(message(e))}; this is not a pass`;
  }
}
export async function importDone(w: World, file: string): Promise<Outcome> {
  const ran = must(await importMap(w, fixture(file)), `a reply for ${file}`);
  expect(done(ran.outcome), `${file} imports: ${ran.outcome.text.slice(0, 900)}`).toBe(true);
  return ran.outcome;
}
export async function importRefused(w: World, file: string): Promise<string> {
  const before = kept(w);
  const ran = must(await importMap(w, fixture(file)), `a reply for ${file}`);
  const r = refusalOf(ran.outcome);
  expect(r.refused, `${file} fails the job: ${ran.outcome.text.slice(0, 600)}`).toBe(true);
  expect(r.outputs, `${file} returns no output`).toBe(0);
  expect(kept(w), `${file} writes nothing to the evidence store`).toEqual(before);
  return r.reason;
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
  const sha = outputsOf(o)[name];
  if (!sha) return `the import wrote no output named ${name}: outputs ${show(o.value['outputs'], 400)}`;
  const bytes = stored(w, sha);
  if (!bytes) return `the evidence store holds no ${name} ${sha}`;
  return parse(bytes.toString('utf8')) ?? `the output ${name} isn't a JSON object`;
}
export function refusalOf(o: Outcome): { refused: boolean; reason: string; outputs: number } {
  const reason = typeof o.value['reason'] === 'string' ? o.value['reason'] : o.isError ? o.text : show(o.value['reason'] ?? '');
  const status = o.value['status'];
  return { refused: o.isError || status === 'refused' || status === 'failed', reason, outputs: Object.keys(outputsOf(o)).length };
}

export interface Row { cx: number; cy: number; cell: number }
export function tablesOf(w: World, o: Outcome): Record<string, string> | string {
  const index = jsonOutput(w, o, 'tables');
  if (typeof index === 'string') return index;
  const out: Record<string, string> = {};
  for (const [layer, text] of Object.entries(index)) {
    if (typeof text !== 'string') return `the tables output gives the layer ${layer} as ${show(text, 100)}, not its table's CSV text`;
    out[layer] = text;
  }
  return out;
}
export function rowsOf(csv: string): Row[] | string {
  const lines = csv.split('\n').map((l) => l.replace(/\r$/, '')).filter((l) => l.trim() !== '');
  const header = (lines[0] ?? '').split(',');
  if (header.slice(0, 3).join(',') !== 'cx,cy,cell') return `the table's header is ${show(lines[0])}, not cx,cy,cell first`;
  const rows: Row[] = [];
  for (const [n, l] of lines.slice(1).entries()) {
    const v = l.split(',').slice(0, 3);
    if (!v.every((x) => /^-?\d+$/.test(x))) return `the table's row ${n + 1} isn't three whole numbers: ${show(l, 200)}`;
    rows.push({ cx: Number(v[0]), cy: Number(v[1]), cell: Number(v[2]) });
  }
  return rows;
}
export function cellsDiffer(rows: Row[], want: Cells): string {
  const seen = new Set<string>();
  const numberOf = new Map<string, number>();
  const srcOf = new Map<number, string>();
  for (const r of rows) {
    const k = `${r.cx},${r.cy}`;
    if (seen.has(k)) return `the table holds (${k}) twice`;
    seen.add(k);
    const w = want.get(k);
    if (!w && r.cell === 0) continue;
    if (!w) return `the table holds a tile at (${k}), which the map leaves empty or doesn't have`;
    const flips = (r.cell >>> 28) & 0xf;
    if (flips !== w.flips) return `(${k}) carries the flip and turn bits ${flips.toString(2)} where the map has ${w.flips.toString(2)}`;
    const number = r.cell & 0x0fffffff;
    if (number === 0) return `(${k}) is empty in the table where the map draws ${w.src}`;
    if (numberOf.has(w.src) && numberOf.get(w.src) !== number) return `(${k}) draws ${w.src} as ${number} where another cell draws it as ${numberOf.get(w.src)}`;
    if (srcOf.has(number) && srcOf.get(number) !== w.src) return `(${k}) numbers ${w.src} ${number}, the number of ${srcOf.get(number)}`;
    numberOf.set(w.src, number);
    srcOf.set(number, w.src);
  }
  const missing = [...want.keys()].find((k) => !seen.has(k));
  return missing ? `the table has no row for (${missing})` : '';
}

export interface SetRow { cx: number; cy: number; tile: number; flip: number; frames: number; rate: string }
export interface MarkSet { id: string; name: string; order: string; grid: Line; atlas: Line; rows: SetRow[] }
function column(cols: Line, name: string, n: number): (number | string)[] | null {
  const c = cols[name];
  if (c === undefined) return null;
  if (isObj(c) && 'const' in c) return Array.from({ length: n }, () => c['const'] as number | string);
  if (!isObj(c)) return [];
  if (Array.isArray(c['data'])) return c['data'] as string[];
  const bytes = Buffer.from(String(c['data'] ?? ''), 'base64');
  const width = ({ i32: 4, u32: 4, f32: 4, u16: 2, u8: 1, f64: 8 } as Record<string, number>)[String(c['dtype'])] ?? 0;
  const out: number[] = [];
  for (let i = 0; width && i + width <= bytes.length; i += width) {
    const d = String(c['dtype']);
    out.push(d === 'i32' ? bytes.readInt32LE(i) : d === 'u32' ? bytes.readUInt32LE(i) : d === 'f32' ? bytes.readFloatLE(i) : d === 'u16' ? bytes.readUInt16LE(i) : d === 'u8' ? bytes[i]! : bytes.readDoubleLE(i));
  }
  return out;
}
export function setsOf(fragment: Line): MarkSet[] | string {
  const items = isObj(fragment['items']) ? (fragment['items'] as Line) : {};
  const sets: MarkSet[] = [];
  for (const [id, item] of Object.entries(items)) {
    const p = isObj(item?.['params']) ? (item['params'] as Line) : {};
    if (!isObj(p['atlas']) || !isObj(p['columns'])) continue;
    const cols = p['columns'] as Line;
    const cx = column(cols, 'cx', 0) ?? [];
    const n = cx.length;
    const get = (name: string, fallback: number | string) => column(cols, name, n) ?? Array.from({ length: n }, () => fallback);
    const [cy, tile, flip, frames, rate] = [get('cy', NaN), get('tile', NaN), get('flip', 0), get('frames', 1), get('frame_rate', '')];
    if ([cy, tile, flip, frames, rate].some((c) => c.length !== n)) return `the set ${id}'s columns aren't all ${n} long: ${show(Object.keys(cols))}`;
    sets.push({
      id, name: String(item['name'] ?? ''), order: String(item['order'] ?? ''), grid: isObj(p['grid']) ? p['grid'] : {}, atlas: p['atlas'] as Line,
      rows: cx.map((x, i) => ({ cx: Number(x), cy: Number(cy[i]), tile: Number(tile[i]), flip: Number(flip[i]), frames: Number(frames[i]), rate: String(rate[i]) })),
    });
  }
  return sets.length ? sets : `the fragment holds no atlas tile set: ${show(Object.keys(items))}`;
}
export function fragmentSets(w: World, o: Outcome): { fragment: Line; sets: MarkSet[] } | string {
  const fragment = jsonOutput(w, o, 'fragment');
  if (typeof fragment === 'string') return fragment;
  const sets = setsOf(fragment);
  return typeof sets === 'string' ? sets : { fragment, sets };
}
export function setNamed(sets: MarkSet[], name: string): MarkSet | string {
  const named = sets.filter((s) => s.name === name);
  return named.length === 1 ? named[0]! : `the fragment has ${named.length} sets named ${name}, not one: ${show(sets.map((s) => s.name))}`;
}

const pair = (v: unknown): [number, number] => (Array.isArray(v) && v.length === 2 ? [Number(v[0]), Number(v[1])] : [NaN, NaN]);
const shifted = (n: number, offset: string): number => (((n % 2) + 2) % 2 === (offset === 'even' ? 0 : 1) ? 1 : 0);
export function centerOf(grid: Line, cx: number, cy: number): [number, number] {
  const [w, h] = pair(grid['cell']);
  if (grid['shape'] === 'isometric') return [((cx - cy) * w) / 2, ((cx + cy) * h) / 2];
  if (grid['shape'] === 'hex') {
    const hex = isObj(grid['hex']) ? grid['hex'] : {};
    const offset = String(hex['offset'] ?? 'odd');
    if ((hex['orient'] ?? 'pointy') === 'pointy') return [w * (cx + shifted(cy, offset) / 2), 0.75 * h * cy];
    return [0.75 * w * cx, h * (cy + shifted(cx, offset) / 2)];
  }
  return [cx * w, cy * h];
}
export function boxOf(set: MarkSet, cx: number, cy: number): [number, number, number, number] {
  const [x, y] = centerOf(set.grid, cx, cy);
  const [dw, dh] = set.atlas['draw'] === undefined ? pair(set.grid['cell']) : pair(set.atlas['draw']);
  const [ax, ay] = set.atlas['anchor'] === undefined ? [0.5, 0.5] : pair(set.atlas['anchor']);
  return [x - ax * dw, y - ay * dh, x + (1 - ax) * dw, y + (1 - ay) * dh];
}
export const near = (a: readonly number[], b: readonly number[], tol = 1e-9): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= tol);

export interface Image { width: number; height: number; rgba: Buffer }
export function decodePng(bytes: Buffer): Image | string {
  if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return 'the atlas isn\'t a PNG';
  let width = 0, height = 0, depth = 0, type = 0, interlace = 0;
  const idat: Buffer[] = [];
  let palette = Buffer.alloc(0), alpha = Buffer.alloc(0);
  for (let p = 8; p < bytes.length;) {
    const len = bytes.readUInt32BE(p);
    const kind = bytes.subarray(p + 4, p + 8).toString('ascii');
    const data = bytes.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]!; type = data[9]!; interlace = data[12]!; }
    if (kind === 'PLTE') palette = Buffer.from(data);
    if (kind === 'tRNS') alpha = Buffer.from(data);
    if (kind === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const channels = ({ 6: 4, 2: 3, 3: 1, 4: 2, 0: 1 } as Record<number, number>)[type];
  if (depth !== 8 || interlace !== 0 || !channels) return `the atlas PNG is depth ${depth}, type ${type}, interlace ${interlace}, which this suite's reader doesn't take`;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= channels ? out[y * stride + x - channels]! : 0;
      const b = y > 0 ? out[(y - 1) * stride + x]! : 0;
      const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels]! : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[y * stride + x] = (v + pred) & 0xff;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = out.subarray(i * channels, i * channels + channels);
    const px = type === 6 ? [s[0]!, s[1]!, s[2]!, s[3]!] : type === 2 ? [s[0]!, s[1]!, s[2]!, 255] : type === 4 ? [s[0]!, s[0]!, s[0]!, s[1]!] : type === 0 ? [s[0]!, s[0]!, s[0]!, 255]
      : [palette[s[0]! * 3]!, palette[s[0]! * 3 + 1]!, palette[s[0]! * 3 + 2]!, alpha[s[0]!] ?? 255];
    rgba.set(px, i * 4);
  }
  return { width, height, rgba };
}
export function atlasOf(w: World, fragment: Line, set: MarkSet): Image | string {
  const asset = String(set.atlas['asset'] ?? '');
  const assets = isObj(fragment['assets']) ? (fragment['assets'] as Line) : {};
  const sha = isObj(assets[asset]) && typeof assets[asset]['sha256'] === 'string' ? String(assets[asset]['sha256']) : asset;
  const bytes = stored(w, sha);
  return bytes ? decodePng(bytes) : `the evidence store holds no atlas ${show(asset)} for the set ${set.name}`;
}
export function cellDiffersFromTile(img: Image, set: MarkSet, k: number, sheet: SheetName, t: number, keyed = false): string {
  const [cw, ch] = pair(set.atlas['cell']);
  const [mx, my] = set.atlas['margin'] === undefined ? [0, 0] : pair(set.atlas['margin']);
  const [sx, sy] = set.atlas['separation'] === undefined ? [0, 0] : pair(set.atlas['separation']);
  const s = SHEETS[sheet];
  if (cw !== s.tileW || ch !== s.tileH) return `the set ${set.name}'s atlas cell is ${show(set.atlas['cell'])}, not its tiles' [${s.tileW}, ${s.tileH}]`;
  const columns = Math.floor((img.width - mx + sx) / (cw + sx));
  const ox = mx + (k % columns) * (cw + sx);
  const oy = my + Math.floor(k / columns) * (ch + sy);
  for (let v = 0; v < ch; v++) for (let u = 0; u < cw; u++) {
    const x = ox + u, y = oy + v;
    if (x >= img.width || y >= img.height) return `atlas cell ${k} lies outside the ${img.width} × ${img.height} atlas`;
    const got = [...img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
    if (keyed && isKeyTexel(u, v)) { if (got[3] !== 0) return `atlas cell ${k}'s texel (${u}, ${v}) is the key color, yet its alpha is ${got[3]}, not 0`; continue; }
    const want = texel(sheet, t, u, v);
    if (got.join() !== want.join()) return `atlas cell ${k}'s texel (${u}, ${v}) is ${got.join(',')} where ${sheet} tile ${t} has ${want.join(',')}`;
  }
  return '';
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const word = (text: string, w: string | number): boolean => new RegExp(`(^|[^0-9A-Za-z_])${escape(String(w))}([^0-9A-Za-z_]|$)`).test(text);
const signed = (n: number): string => (n < 0 ? `[-−]${-n}` : String(n));
export const namesCell = (text: string, cx: number, cy: number): boolean => new RegExp(`\\(\\s*${signed(cx)}\\s*,\\s*${signed(cy)}\\s*\\)`).test(text);

export type PlantName = 'base64_high_byte_first' | 'keeps_file_numbers' | 'moves_corner_to_origin' | 'reads_stagger_as_square' | 'swaps_stagger_axis' | 'leaves_draw_out' | 'mean_frame_time';
const toolOf = (name: PlantName | 'as_is'): string => `${name === 'as_is' ? 'runs-as-is' : name.replace(/_/g, '-')}@1.0.0`;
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
  writeFileSync(join(folder, 'deep-2388-plant.mjs'), readFileSync(join(HERE, 'plant', 'plant.mjs.fixture')));
  writeFileSync(join(folder, 'deep-2388-plan.json'), `${JSON.stringify({ entry: runs['entry'], plant: name === 'as_is' ? null : name })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  const descriptor = { ...right.descriptor, tool: toolOf(name), run: { ...runs, entry: 'deep-2388-plant.mjs' } };
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor }, null, 2)}\n`);
  const manifest: Line = { id: `test/${toolOf(name).split('@')[0]!}`, version: '1.0.0', digest: 'd1:0', job_tools: [{ kind: KIND, tool: toolOf(name) }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest['digest'] = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
export interface Planted { problem: string; tool: string; asIs: string; control: Ran | null; controlListed: boolean; install: Ran | null; listed: string[] }
export async function plant(w: World, name: PlantName): Promise<Planted> {
  const out: Planted = { problem: '', tool: toolOf(name), asIs: toolOf('as_is'), control: null, controlListed: false, install: null, listed: [] };
  const right = await rightTool();
  if (typeof right === 'string') return { ...out, problem: right };
  const add = async (which: PlantName | 'as_is'): Promise<Ran | string> => {
    try {
      const dir = join(w.tmp, `planted-${which}`);
      if (existsSync(dir)) return { code: 0, stdout: 'installed already', stderr: '' };
      plantedPlugin(dir, right, which);
      return await run(['install', dir], w.home, w.work);
    } catch (e) { return `BLOCKED: the plug-in of ${toolOf(which)} couldn't be made or installed: ${first(message(e))}; this is not a pass`; }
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
export async function plantRefusal(w: World, name: PlantName): Promise<string> {
  const p = await plant(w, name);
  expect(p.problem).toBe('');
  expect(p.control?.code, `the right importer through the planted entry installs: ${said(p.control).slice(-800)}`).toBe(0);
  expect(p.controlListed, 'and deep_job lists it').toBe(true);
  expect(p.install?.code, `the planted ${name} is refused at install: ${said(p.install).slice(-800)}`).not.toBe(0);
  expect(p.listed, 'and deep_job doesn\'t list it').not.toContain(p.tool);
  return said(p.install);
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
export const mergeBase = (): string => execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
