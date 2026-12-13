import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { afterAll, expect } from 'vitest';
import { FULL, REPO, TIMEOUT, inconclusive, isObject, obj, present, presented, runShow, scenarioOf, sha256, show, str, type JsonObject, type JsonValue } from '../../169/helpers.ts';
import type { Atom, Fixture, V3 } from './fixtures.ts';

export { REPO, TIMEOUT, inconclusive, isObject, obj, sha256, show, str };
export type { JsonObject, JsonValue };

export const AC = { 2: 'AC2 #517.4759caac', 3: 'AC3 #517.ca8ee481', 9: 'AC9 #517.092ecc8d' } as const;
export const CRITERION_9 = '#517.092ecc8d';
export const MOLECULE_TOOL = 'molecule-import@1.0.0';
export const SCENE_TOOL = 'scene-import@1.0.0';
export const SCALE = 0.1;
export const NEAR = 1e-9;

const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const NODE = process.execPath;
const IMPORT_PACKAGE = join(REPO, 'packages', 'jobs', 'import');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

const made: string[] = [];
const owned = new Set<number>();
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { owned.delete(pid); }
  const until = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { owned.delete(pid); }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dm517-'));
  made.push(dir);
  return dir;
}
function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
const firstLine = (e: unknown): string => (e instanceof Error ? e.message : String(e)).split('\n')[0] ?? '';
const parse = (text: string): JsonObject | undefined => { try { const v = JSON.parse(text) as JsonValue; return isObject(v) ? v : undefined; } catch { return undefined; } };

interface Ran { code: number | null; out: string }
function cli(args: string[], home: string, cwd: string): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 600_000);
    child.on('error', (e) => { clearTimeout(timer); done({ code: null, out: `${out}${e.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); done({ code, out }); });
  });
}
async function startHub(home: string, env: Record<string, string>): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-4000)));
  const ready = await new Promise<JsonObject | undefined>((done) => {
    const timer = setTimeout(() => done(undefined), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) { clearTimeout(timer); done(parse(out.split('\n')[0]!)); } });
    child.on('exit', () => { clearTimeout(timer); done(undefined); });
  });
  if (ready?.['ready'] !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 400)} ${err.slice(-1200)}`);
}

class Mcp {
  private lines: string[] = [];
  private wakers = new Set<() => void>();
  private n = 0;
  constructor(private readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) { this.lines.push(buffer.slice(0, i)); buffer = buffer.slice(i + 1); }
      for (const wake of [...this.wakers]) wake();
    });
    child.stdin!.on('error', () => undefined);
  }
  request(method: string, params: JsonObject): Promise<JsonObject> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.wakers.delete(look); fail(Error(`deep mcp gave no reply to ${method} in 20 minutes`)); }, 1_200_000);
      const look = () => {
        const at = this.lines.findIndex((l) => parse(l)?.['id'] === id);
        if (at >= 0) { clearTimeout(timer); this.wakers.delete(look); done(parse(this.lines.splice(at, 1)[0]!)!); }
        else if (this.child.exitCode !== null) { clearTimeout(timer); this.wakers.delete(look); fail(Error(`deep mcp exited ${this.child.exitCode}`)); }
      };
      this.wakers.add(look);
      look();
    });
  }
  notify(method: string): void { this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params: {} })}\n`); }
}
async function startMcp(home: string, cwd: string): Promise<Mcp> {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-517-molecule', version: '0' } });
  if (!init['result']) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { home: string; work: string; evidence: string; mcp: Mcp }
export interface Outcome { isError: boolean; value: JsonObject; text: string }
async function deepJob(w: World, args: JsonObject): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply['error']) return { isError: true, value: obj(reply['error'], 'the error'), text: JSON.stringify(reply['error']) };
  const result = isObject(reply['result']) ? reply['result'] : {};
  const content = Array.isArray(result['content']) ? result['content'].filter(isObject) : [];
  const text = String(content.find((c) => c['type'] === 'text')?.['text'] ?? '');
  const value = isObject(result['structuredContent']) ? result['structuredContent'] : parse(text) ?? {};
  return { isError: result['isError'] === true, value, text: text || JSON.stringify(value) };
}

async function openWorld(tools: string[], plant: string | null): Promise<World | string> {
  for (const bin of ['deep-hook', 'deep-evidence']) if (!existsSync(join(REPO, 'target', 'debug', bin))) return `BLOCKED: no debug ${bin} is built (README, Run them); the hub won't run without it`;
  if (!existsSync(CLI)) return 'BLOCKED: packages/cli/dist/main.js is not built (npm run build --workspaces)';
  let w: World | undefined;
  let why = '';
  for (let attempt = 0; attempt < 2 && !w; attempt++) {
    try {
      const tmp = tempDir();
      const home = join(tmp, 'home');
      const work = join(tmp, 'work');
      mkdirSync(home);
      mkdirSync(work);
      writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
      await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), ...(plant ? { DEEP_517_PLANT: plant } : {}) });
      w = { home, work, evidence: join(home, '.deepbuild', 'evidence'), mcp: await startMcp(home, work) };
    } catch (e) { why = firstLine(e); }
  }
  if (!w) return why.startsWith('BLOCKED:') ? why : `BLOCKED: ${why}`;
  const installed = await cli(['install', IMPORT_PACKAGE], w.home, w.work);
  if (installed.code !== 0) return `BLOCKED: deep install packages/jobs/import failed, exit ${String(installed.code)}: ${installed.out.trim().slice(-1200)}`;
  let listed: Outcome;
  try { listed = await deepJob(w, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${firstLine(e)}`; }
  const kinds = Array.isArray(listed.value['kinds']) ? listed.value['kinds'].filter(isObject) : [];
  const kind = kinds.find((k) => k['kind'] === 'import');
  const names = (kind && Array.isArray(kind['tools']) ? kind['tools'].filter(isObject) : []).map((t) => String(t['tool']));
  const missing = tools.filter((t) => !names.includes(t));
  return missing.length ? `the import kind lists no ${missing.join(' and ')}; its tools: ${names.join(', ') || 'none'}` : w;
}

const worlds = new Map<string, Promise<World | string>>();
export async function world(tools: string[], plant: string | null = null): Promise<World> {
  const key = `${tools.join('+')}|${plant ?? ''}`;
  if (!worlds.has(key)) worlds.set(key, openWorld(tools, plant));
  const w = await worlds.get(key)!;
  if (typeof w === 'string') return expect.fail(`${w}; this is not a pass`);
  return w;
}

export async function runImport(w: World, tool: string, f: Fixture, params: JsonObject): Promise<Outcome> {
  const dir = join(w.work, sha256(f.bytes).slice(0, 16));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, f.file), f.bytes);
  try {
    return await deepJob(w, { op: 'run', kind: 'import', tool, params: JSON.stringify(params), inputs: [{ name: 'file', path: join(dir, f.file) }] });
  } catch (e) {
    return expect.fail(`BLOCKED: the import of ${f.file} gave no reply: ${firstLine(e)}; this is not a pass`);
  }
}
export const importMolecule = (w: World, f: Fixture): Promise<Outcome> => runImport(w, MOLECULE_TOOL, f, { from: 'molecule' });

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
export function mustBeDone(o: Outcome, what: string): void {
  expect(!o.isError && o.value['status'] === 'done', `${what} is done: ${o.text.slice(0, 1500)}`).toBe(true);
}
export function output(w: World, o: Outcome, name: string): Buffer {
  const outputs = isObject(o.value['outputs']) ? o.value['outputs'] : {};
  const entry = outputs[name];
  const sha = isObject(entry) && typeof entry['sha256'] === 'string' ? entry['sha256'] : '';
  expect(/^[0-9a-f]{64}$/.test(sha), `the import's outputs name ${name} by its sha256: ${show(o.value['outputs'], 600)}`).toBe(true);
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `the evidence store holds the ${name} output ${sha}`).toBe(true);
  return readFileSync(path);
}
export function jsonOutput(w: World, o: Outcome, name: string): JsonObject {
  const text = output(w, o, name).toString('utf8');
  return obj(parse(text) ?? null, `the ${name} output as one JSON object (${text.slice(0, 200)})`);
}

export type Row = Record<string, string>;
export function table(w: World, o: Outcome, name: string): { header: string[]; rows: Row[] } {
  const lines = output(w, o, name).toString('utf8').split(/\r?\n/).filter((l) => l !== '');
  const cells = (l: string) => l.split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  const header = cells(lines[0] ?? '');
  return { header, rows: lines.slice(1).map((l) => Object.fromEntries(cells(l).map((c, i) => [header[i] ?? `${i}`, c]))) };
}
export interface Bond { a: number; b: number; order: number; from: string }
export function bonds(w: World, o: Outcome): Bond[] {
  const { header, rows } = table(w, o, 'bonds');
  expect(header, 'the bonds table header').toEqual(['a', 'b', 'order', 'from']);
  return rows.map((r) => ({ a: Number(r['a']), b: Number(r['b']), order: Number(r['order']), from: r['from'] ?? '' }));
}
export function atomsDiffer(w: World, o: Outcome, want: Atom[], pdb: boolean): string[] {
  const { header, rows } = table(w, o, 'atoms');
  const head = pdb ? ['element', 'x', 'y', 'z', 'name', 'residue', 'chain'] : ['element', 'x', 'y', 'z'];
  const out: string[] = [];
  if (header.join(',') !== head.join(',')) out.push(`the atoms header is ${header.join(',')}, not ${head.join(',')}`);
  if (rows.length !== want.length) out.push(`${rows.length} atom rows, where the file's first model has ${want.length}`);
  want.forEach((a, i) => {
    const r = rows[i] ?? {};
    if (r['element'] !== a.element) out.push(`row ${i} (${a.name.trim() || a.element}) is element ${String(r['element'])}, not ${a.element}`);
    const xyz = ['x', 'y', 'z'].map((k) => Number(r[k]));
    if (xyz.some((v, k) => v !== a.pos[k])) out.push(`row ${i} stands at ${xyz.join(', ')}, not the file's ${a.pos.join(', ')}`);
    if (pdb && r['name'] !== a.name.trim()) out.push(`row ${i} is named ${String(r['name'])}, not ${a.name.trim()}`);
  });
  return out;
}

export function failedCheck(o: Outcome, check: string): string {
  expect(o.value['status'], `the planted import fails: ${o.text.slice(0, 1200)}`).toBe('failed');
  expect(o.value['check'], `the failing check is ${check}: ${o.text.slice(0, 1200)}`).toBe(check);
  return typeof o.value['reason'] === 'string' ? o.value['reason'] : '';
}
export const namesRow = (reason: string, row: number): boolean => new RegExp(`(?<![\\d.])${row}(?![\\d.])`).test(reason);
export const namesPair = (reason: string, a: number, b: number): boolean => new RegExp(`(?<![\\d.])${a}(?![\\d.])\\D{1,24}(?<![\\d.])${b}(?![\\d.])`).test(reason);

export function refusedKeepingNothing(w: World, o: Outcome, before: string[], what: string): string {
  expect(o.value['status'], `${what} is refused: ${o.text.slice(0, 1200)}`).toBe('refused');
  expect(isObject(o.value['outputs']) ? Object.keys(o.value['outputs']) : [], `${what} returns no output`).toEqual([]);
  expect(kept(w), `${what} keeps nothing in the evidence store`).toEqual(before);
  return typeof o.value['reason'] === 'string' ? o.value['reason'] : '';
}

export function itemNamed(document: JsonObject, id: string): JsonObject {
  const items = obj(document['items'], 'the fragment items');
  const found = Object.entries(items).filter(([key, v]) => isObject(v) && (key === id || v['id'] === id || v['name'] === id)).map(([, v]) => v as JsonObject);
  expect(found.length, `the fragment holds one item ${id}: ${show(Object.keys(items))}`).toBe(1);
  return found[0]!;
}
const vec = (v: JsonValue | undefined, n: number, what: string): number[] => {
  expect(Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number'), `${what} is ${n} numbers, got ${show(v, 200)}`).toBe(true);
  return v as number[];
};
export interface Element { id: number; pos: V3; rot: [number, number, number, number]; scale: V3; proto: number }
export function elementsOf(item: JsonObject, what: string): Element[] {
  expect(item['kind'], `${what} is an instance@1 item`).toBe('instance@1');
  const p = obj(item['params'], `${what}.params`);
  const ids = p['ids'];
  expect(Array.isArray(ids), `${what}.ids is a column: ${show(ids, 200)}`).toBe(true);
  const n = (ids as JsonValue[]).length;
  const at = isObject(item['at']) && Array.isArray(item['at']['pos']) ? vec(item['at']['pos'], 3, `${what}.at.pos`) : [0, 0, 0];
  const pos = p['pos'];
  expect(Array.isArray(pos) && pos.length === n, `${what}.pos has one row per element: ${show(pos, 200)}`).toBe(true);
  const rot = p['rot'];
  const scale = p['scale'];
  const scaleOf = (k: number): V3 => {
    if (scale === undefined || scale === null) return [1, 1, 1];
    if (typeof scale === 'number') return [scale, scale, scale];
    if (Array.isArray(scale) && scale.length === n && scale.every(Array.isArray)) return vec(scale[k], 3, `${what}.scale[${k}]`) as V3;
    if (Array.isArray(scale) && scale.length === 3 && scale.every((x) => typeof x === 'number')) return scale as V3;
    const s = Array.isArray(scale) ? scale[k] : undefined;
    return typeof s === 'number' ? [s, s, s] : expect.fail(`${what}.scale is not a vec3 or a column: ${show(scale, 200)}`);
  };
  return (ids as JsonValue[]).map((id, k) => {
    const here = vec((pos as JsonValue[])[k], 3, `${what}.pos[${k}]`);
    const q = Array.isArray(rot) ? vec(rot[k], 4, `${what}.rot[${k}]`) : [0, 0, 0, 1];
    const proto = Array.isArray(p['proto']) ? Number(p['proto'][k]) : 0;
    return { id: Number(id), pos: [here[0]! + at[0]!, here[1]! + at[1]!, here[2]! + at[2]!], rot: q as [number, number, number, number], scale: scaleOf(k), proto };
  });
}
export function rotate([x, y, z, w]: [number, number, number, number], [vx, vy, vz]: V3): V3 {
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}
export const scaled = (v: V3, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s];
export const near = (a: readonly number[], b: readonly number[], tol = NEAR): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= tol);

export const PICTURES = join(REPO, 'docs', 'evidence', '517');
export const TASTE = join(REPO, 'tests', 'acceptance', '517', 'molecule', 'TASTE.json');
export function readTaste(): JsonObject | null {
  if (!existsSync(TASTE)) return null;
  const v = parse(readFileSync(TASTE, 'utf8'));
  return v ?? expect.fail('TASTE.json is not one JSON object');
}

let showBin: string | null = null;
export function deepShow(): string {
  if (showBin) return showBin;
  const args = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', FULL];
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20, env: { ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' } });
  if (r.error || r.status !== 0) return expect.fail(`BLOCKED: cargo ${args.join(' ')} failed: ${r.error?.message ?? (r.stderr ?? '').slice(-3000)}; this is not a pass`);
  const bin = join(tempDir(), 'deep-show');
  copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  showBin = bin;
  return bin;
}
export const PANEL: [number, number] = [1512, 982];
export function snapshot(evidence: string, doc: string, document: JsonObject, what: string): Buffer {
  const replies = runShow(deepShow(), scenarioOf({ evidence, docs: [doc], panel: PANEL, calls: [present(doc, document), { call: 'view', panel: 'main' }] }), what);
  presented(replies[0], what);
  const view = isObject(replies[1]) ? replies[1]['view'] : undefined;
  const shot = isObject(view) && isObject(view['snapshot']) ? view['snapshot']['sha256'] : undefined;
  if (typeof shot !== 'string') return expect.fail(`BLOCKED: the renderer gave ${what} no snapshot (a GPU is needed): ${show(replies[1], 800)}; this is not a pass`);
  return readFileSync(join(evidence, shot.slice(0, 2), shot.slice(2)));
}
