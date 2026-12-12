import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';
import { pngOf, sha256 } from './fixtures.ts';

export { sha256 };
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const HERE = fileURLToPath(new URL('./', import.meta.url));
const DEBUG = join(REPO, 'target', 'debug');
export const TIMEOUT = 1_800_000;

export const AC = { 1: 'AC1 #516.9a8b41f3', 2: 'AC2 #516.8719f43a', 3: 'AC3 #516.e95c476f' } as const;

export type Line = { [key: string]: any };
export const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
export const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh516-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
function until(done: () => boolean, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const bound = setTimeout(() => { clearImmediate(tick); reject(Error('still running')); }, ms);
    let tick: NodeJS.Immediate;
    const look = () => { if (done()) { clearTimeout(bound); resolve(); } else tick = setImmediate(look); };
    tick = setImmediate(look);
  });
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { void 0; }
  await until(() => ![...owned].some(alive), 3000).catch(() => undefined);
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

async function startHub(home: string, env: Record<string, string>): Promise<ChildProcess> {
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
  return child;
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-516', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}
async function job(w: { mcp: Mcp }, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export const IMPORT_PACKAGE = join(REPO, 'packages', 'jobs', 'import');
export const KIND = 'import';
export type Format = 'sprites' | 'midi';
const TOOL_NAME: Record<Format, RegExp> = { sprites: /^sprites?[a-z0-9_-]*@\d+\.\d+\.\d+$/, midi: /^midi[a-z0-9_-]*@\d+\.\d+\.\d+$/ };

export interface World { tmp: string; home: string; work: string; mcp: Mcp; evidence: string; tool: string; format: Format }
async function toolsOf(w: { mcp: Mcp }): Promise<string[] | string> {
  let listed: Outcome;
  try { listed = await job(w, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${first(message(e))}; this is not a pass`; }
  const kinds = Array.isArray(listed.value['kinds']) ? (listed.value['kinds'] as Line[]) : [];
  const kind = kinds.find((k) => k['kind'] === KIND);
  if (!kind) return `deep_job lists no kind ${KIND}: ${listed.text.slice(0, 600)}`;
  return (Array.isArray(kind['tools']) ? kind['tools'] : []).filter(isObj).map((t) => String(t['tool']));
}
export async function openWorld(format: Format): Promise<World | string> {
  for (const bin of ['deep-hook', 'deep-evidence']) if (!existsSync(join(DEBUG, bin))) return `BLOCKED: no ${bin} is built (README, Run them); the hub won't run without it; this is not a pass`;
  let w: Omit<World, 'tool' | 'format'> | undefined;
  let why = '';
  for (let attempt = 0; attempt < 3 && !w; attempt++) {
    try {
      const tmp = tempDir();
      const home = join(tmp, 'h');
      const work = join(tmp, 'work');
      mkdirSync(home);
      mkdirSync(work);
      writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
      await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
      const mcp = await startMcp(home, work);
      w = { tmp, home, work, mcp, evidence: join(home, '.deepbuild', 'evidence') };
    } catch (e) { why = first(message(e)); }
  }
  if (!w) return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`;
  const ran = await run(['install', IMPORT_PACKAGE], w.home, w.work);
  if (ran.code !== 0) return `BLOCKED: deep install packages/jobs/import didn't load it: exit ${String(ran.code)}: ${said(ran).trim().slice(-1200)}; this is not a pass`;
  const tools = await toolsOf(w);
  if (typeof tools === 'string') return tools;
  const mine = tools.filter((t) => TOOL_NAME[format].test(t));
  if (mine.length !== 1) return `the kind ${KIND} lists ${mine.length} tools whose name starts ${format === 'sprites' ? 'sprite' : 'midi'}, not one; its tools: ${tools.join(', ') || 'none'}`;
  return { ...w, tool: mine[0]!, format };
}

export interface Given { name: string; file: string; bytes: Buffer }
export async function importRun(w: World, params: Line, inputs: Given[], toolName = w.tool): Promise<Outcome> {
  const dir = join(w.work, `run-${sha256(JSON.stringify(params) + inputs.map((i) => sha256(i.bytes)).join()).slice(0, 12)}`);
  mkdirSync(dir, { recursive: true });
  for (const i of inputs) writeFileSync(join(dir, i.file), i.bytes);
  try {
    return await job(w, { op: 'run', kind: KIND, tool: toolName, params: JSON.stringify(params), inputs: inputs.map((i) => ({ name: i.name, path: join(dir, i.file) })) });
  } catch (e) {
    const reason = `BLOCKED: the run gave no reply: ${first(message(e))}; this is not a pass`;
    return { isError: false, value: { status: 'BLOCKED', reason }, text: reason };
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
export function outputBytes(w: World, o: Outcome, name: string): Buffer | string {
  const sha = outputsOf(o)[name];
  if (!sha) return `the import wrote no output named ${name}: outputs ${show(Object.keys(outputsOf(o)), 600)}`;
  return stored(w, sha) ?? `the evidence store holds no ${name} ${sha}`;
}
export function jsonOutput(w: World, o: Outcome, name: string): Line | string {
  const bytes = outputBytes(w, o, name);
  if (typeof bytes === 'string') return bytes;
  return parse(bytes.toString('utf8')) ?? `the output ${name} isn't a JSON object`;
}
export function refusalOf(o: Outcome): { refused: boolean; reason: string; outputs: number } {
  const reason = typeof o.value['reason'] === 'string' ? o.value['reason'] : o.isError ? o.text : show(o.value['reason'] ?? '');
  const status = o.value['status'];
  return { refused: o.isError || status === 'refused' || status === 'failed', reason, outputs: Object.keys(outputsOf(o)).length };
}

export interface Image { width: number; height: number; rgba: Buffer }
export function decodePng(bytes: Buffer): Image | string {
  if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return 'not a PNG';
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
  if (depth !== 8 || interlace !== 0 || !channels) return `a PNG of depth ${depth}, type ${type}, interlace ${interlace}, which this suite's reader doesn't take`;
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
const rawOf = (im: Image): Buffer => {
  const raw = Buffer.alloc((im.width * 4 + 1) * im.height);
  for (let y = 0; y < im.height; y++) im.rgba.copy(raw, y * (im.width * 4 + 1) + 1, y * im.width * 4, (y + 1) * im.width * 4);
  return deflateSync(raw);
};
export const pngBytes = (im: Image): Buffer => pngOf(im.width, im.height, [['IDAT', rawOf(im)]]);
export function sideBySide(images: Image[]): Image {
  const width = images.reduce((n, im) => n + im.width, 0);
  const height = Math.max(...images.map((im) => im.height));
  const rgba = Buffer.alloc(width * height * 4);
  let left = 0;
  for (const im of images) {
    for (let y = 0; y < im.height; y++) im.rgba.copy(rgba, (y * width + left) * 4, y * im.width * 4, (y + 1) * im.width * 4);
    left += im.width;
  }
  return { width, height, rgba };
}
export function apngOf(frames: Image[], fps: number): Buffer {
  const { width, height } = frames[0]!;
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(frames.length, 0);
  const parts: [string, Buffer][] = [['acTL', actl]];
  let seq = 0;
  frames.forEach((im, k) => {
    const fctl = Buffer.alloc(26);
    fctl.writeUInt32BE(seq++, 0);
    fctl.writeUInt32BE(width, 4);
    fctl.writeUInt32BE(height, 8);
    fctl.writeUInt16BE(1, 20);
    fctl.writeUInt16BE(fps, 22);
    parts.push(['fcTL', fctl]);
    if (k === 0) parts.push(['IDAT', rawOf(im)]);
    else { const n = Buffer.alloc(4); n.writeUInt32BE(seq++, 0); parts.push(['fdAT', Buffer.concat([n, rawOf(im)])]); }
  });
  return pngOf(width, height, parts);
}

export function binary(name: 'deep-show' | 'deep-canvas-render'): string {
  const path = join(DEBUG, name);
  expect(existsSync(path), `BLOCKED: no ${name} is built under target/debug (README, Run them); this is not a pass`).toBe(true);
  return path;
}
function lines(bin: string, args: string[], input: string, what: string): Line[] {
  const r = spawnSync(bin, args, { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000, killSignal: 'SIGKILL' });
  expect(r.error, `${what}: ${r.error?.message ?? ''}`).toBeUndefined();
  expect(r.status, `${what} exits 0; stdout ${String(r.stdout).slice(0, 600)}; stderr ${String(r.stderr).slice(-1500)}`).toBe(0);
  return String(r.stdout).split('\n').filter((l) => l !== '').map((l) => parse(l) ?? { unparsed: l });
}
export function raster(dir: string, doc: Line, times: number[], store: string, what: string): Image[] {
  const asks = times.map((t, k) => ({ out: join(dir, `${what.replace(/[^a-z0-9]+/gi, '-')}-${k}.png`), doc, look: 'clean', t, store }));
  const answers = lines(binary('deep-canvas-render'), ['raster'], `${asks.map((a) => JSON.stringify(a)).join('\n')}\n`, `deep-canvas-render raster (${what})`);
  expect(answers.length, `deep-canvas-render raster answers each line (${what})`).toBe(asks.length);
  return answers.map((a, k) => {
    expect(a['ok'], `${what} at t ${times[k]} is drawn: ${show(a, 600)}`).toBe(true);
    return must(decodePng(readFileSync(asks[k]!.out)), `${what} at t ${times[k]}: the canvas's PNG`);
  });
}

const DOC = '01JB0516D00000000000000001';
const PEER = { pid: 3002, start: 3_000 };
export function showAndPlan(evidence: string, document: Line, item: string): { shown: Line; plan: Line } {
  const payload = JSON.parse(JSON.stringify(document)) as Line;
  for (const i of Object.values(isObj(payload['items']) ? payload['items'] : {})) if (isObj(i)) delete i['layer'];
  const scenario = {
    evidence, sessions: {},
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
    calls: [{ call: 'deep show', peer: PEER, doc: DOC, document: payload, include: ['issues'] }, { call: 'score_plan', doc: DOC, item }],
  };
  const [answer] = lines(binary('deep-show'), ['run'], `${JSON.stringify(scenario)}\n`, 'deep-show run');
  const replies = Array.isArray(answer?.['replies']) ? (answer['replies'] as Line[]) : [];
  expect(replies.length, `deep-show run answers both calls: ${show(answer, 1200)}`).toBe(2);
  return { shown: replies[0]!, plan: replies[1]! };
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const word = (text: string, w: string | number): boolean => new RegExp(`(^|[^0-9A-Za-z_])${escape(String(w))}([^0-9A-Za-z_]|$)`).test(text);

export type PlantName = 'drops_trim_offsets' | 'ignores_tempo_change';
const PLANTED: Record<PlantName, Format> = { drops_trim_offsets: 'sprites', ignores_tempo_change: 'midi' };
const toolOf = (name: PlantName | 'as_is', format: Format): string => `${name === 'as_is' ? `${format}-as-is` : name.replace(/_/g, '-')}@1.0.0`;
interface Registered { kind: string; descriptor: Line }
async function rightTool(format: Format): Promise<Registered | string> {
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
  const mine = tools.filter((t) => t.kind === KIND && TOOL_NAME[format].test(String(t.descriptor['tool'])));
  if (mine.length !== 1) return `the import plug-in registers ${mine.length} ${format} tools, not one`;
  const runs = mine[0]!.descriptor['run'];
  if (!isObj(runs) || typeof runs['dir'] !== 'string' || typeof runs['entry'] !== 'string') return `the ${format} tool doesn't run as its own files (run {dir, entry}): ${show(runs, 200)}`;
  return mine[0]!;
}
const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
function plantedPlugin(dir: string, right: Registered, name: PlantName | 'as_is', format: Format): void {
  const runs = right.descriptor['run'] as Line;
  const folder = join(dir, String(runs['dir']));
  mkdirSync(dir, { recursive: true });
  cpSync(join(IMPORT_PACKAGE, String(runs['dir'])), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-516-plant.mjs'), readFileSync(join(HERE, 'plant', 'plant.mjs.fixture')));
  writeFileSync(join(folder, 'deep-516-plan.json'), `${JSON.stringify({ entry: runs['entry'], plant: name === 'as_is' ? null : name })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  const tool = toolOf(name, format);
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor: { ...right.descriptor, tool, run: { ...runs, entry: 'deep-516-plant.mjs' } } }, null, 2)}\n`);
  const manifest: Line = { id: `test/${tool.split('@')[0]!}`, version: '1.0.0', digest: 'd1:0', job_tools: [{ kind: KIND, tool }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest['digest'] = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
export async function plantRefusal(w: World, name: PlantName): Promise<string> {
  const format = PLANTED[name];
  const right = must(await rightTool(format), `the ${format} tool's own descriptor`);
  const install = async (which: PlantName | 'as_is'): Promise<Ran> => {
    const dir = join(w.tmp, `planted-${which}-${format}`);
    plantedPlugin(dir, right, which, format);
    return run(['install', dir], w.home, w.work);
  };
  const control = await install('as_is');
  expect(control.code, `the right ${format} importer through the planted entry installs: ${said(control).slice(-800)}`).toBe(0);
  expect(must(await toolsOf(w), 'deep_job lists the kind\'s tools'), 'and deep_job lists it').toContain(toolOf('as_is', format));
  const planted = await install(name);
  expect(planted.code, `the planted ${name} is refused at install: ${said(planted).slice(-800)}`).not.toBe(0);
  expect(must(await toolsOf(w), 'deep_job lists the kind\'s tools'), 'and deep_job doesn\'t list it').not.toContain(toolOf(name, format));
  return said(planted);
}

export const shownDir = (): string => { const dir = join(tmpdir(), 'deep-516-shown'); mkdirSync(dir, { recursive: true }); return dir; };
export const TASTE = join(REPO, 'docs', 'evidence', '516', 'taste.json');
