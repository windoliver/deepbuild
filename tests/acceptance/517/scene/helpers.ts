import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { afterAll, expect } from 'vitest';
import { REPO, TIMEOUT, done, isObj, must, outputsOf, parse, refusalOf, said, show, word, type Line, type Outcome, type Ran } from '../../2388/helpers.ts';
import { FIXTURES } from './fixtures.ts';
import { readGlb, type Glb } from './gltf.ts';

export { TIMEOUT, must, show, word, type Line };
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;

export const AC = {
  1: 'AC1 #517.4d63eb8b', 4: 'AC4 #517.87680799', 5: 'AC5 #517.4a92f27a',
  6: 'AC6 #517.3009e595', 7: 'AC7 #517.7b2dab30', 8: 'AC8 #517.7598b17e',
} as const;
export const SCENE_TOOL = 'scene-import@1.0.0';
export const KIND = 'import';
export type Plant = 'copies-mesh-per-instance' | 'nearest-binding' | 'assumes-30' | 'ignores-variant-param' | 'drops-animation' | 'missing-layer-empty';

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

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|GIT_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
function runCli(args: readonly string[], home: string, cwd: string): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 900_000);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${e.message}` }); });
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
  request(method: string, params: Line, timeoutMs = 900_000): Promise<Line> {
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-517-scene', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; work: string; mcp: Mcp; evidence: string; files: string; plant: Plant | null }
async function jobCall(w: Pick<World, 'mcp'>, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}
export async function openWorld(plant: Plant | null = null): Promise<World | string> {
  for (const bin of ['deep-hook', 'deep-evidence']) if (!existsSync(join(REPO, 'target', 'debug', bin))) return `BLOCKED: no ${bin} is built (README, Run them); the hub won't run without it; this is not a pass`;
  let w: World | undefined;
  let why = '';
  for (let attempt = 0; attempt < 3 && !w; attempt++) {
    try {
      const tmp = realpathSync(mkdtempSync('/tmp/dh517s-'));
      made.push(tmp);
      const home = join(tmp, 'home');
      const work = join(tmp, 'work');
      const files = join(tmp, 'fx');
      for (const d of [home, work, files]) mkdirSync(d);
      writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
      await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), ...(plant ? { DEEP_517_PLANT: plant } : {}) });
      const mcp = await startMcp(home, work);
      for (const [name, make] of Object.entries(FIXTURES)) writeFileSync(join(files, name), make());
      w = { tmp, home, work, mcp, evidence: join(home, '.deepbuild', 'evidence'), files, plant };
    } catch (e) { why = (e instanceof Error ? e.message : String(e)).split('\n')[0] ?? ''; }
  }
  if (!w) return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`;
  const ran = await runCli(['install', join(REPO, 'packages', 'jobs', 'import')], w.home, w.work);
  if (ran.code !== 0) return `BLOCKED: deep install packages/jobs/import${plant ? ` on a hub planted ${plant}` : ''} didn't load it: exit ${String(ran.code)}: ${said(ran).trim().slice(-1200)}; this is not a pass`;
  let listed: Outcome;
  try { listed = await jobCall(w, { op: 'list' }); } catch (e) { return `BLOCKED: deep_job {op: list} gave no reply: ${String(e)}; this is not a pass`; }
  const kind = (Array.isArray(listed.value['kinds']) ? (listed.value['kinds'] as Line[]) : []).find((k) => k['kind'] === KIND);
  const tools = (Array.isArray(kind?.['tools']) ? (kind!['tools'] as unknown[]) : []).filter(isObj).map((t) => String(t['tool']));
  if (!tools.includes(SCENE_TOOL)) return `the kind ${KIND} lists no ${SCENE_TOOL}; its tools: ${tools.join(', ') || 'none'}`;
  return w;
}

export function stored(w: World, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
export function kept(w: World): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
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

export async function importScene(w: World, file: string, extra: Line = {}): Promise<Outcome> {
  const params = JSON.stringify({ from: 'scene', ...extra });
  try {
    return await jobCall(w, { op: 'run', kind: KIND, tool: SCENE_TOOL, params, inputs: [{ name: 'file', path: join(w.files, file) }] });
  } catch (e) {
    throw Error(`BLOCKED: the import of ${file} gave no reply: ${String(e)}; this is not a pass`);
  }
}

export interface Imported { bytes: Buffer; glb: Glb; report: Line }
const imports = new Map<string, Promise<Imported>>();
async function importOnce(w: World, file: string, extra: Line): Promise<Imported> {
  const o = await importScene(w, file, extra);
  expect(done(o), `${file} ${show(extra)} imports: ${o.text.slice(0, 1200)}`).toBe(true);
  const outs = outputsOf(o);
  const glbBytes = stored(w, outs['mesh'] ?? '');
  expect(glbBytes, `the evidence store holds the mesh output ${outs['mesh'] ?? '(none)'}: outputs ${show(o.value['outputs'], 600)}`).not.toBeNull();
  const reportBytes = stored(w, outs['report'] ?? '');
  expect(reportBytes, `the evidence store holds the report output ${outs['report'] ?? '(none)'}`).not.toBeNull();
  const report = parse(reportBytes!.toString('utf8'));
  expect(isObj(report), 'the report is a JSON object').toBe(true);
  return { bytes: glbBytes!, glb: must(readGlb(glbBytes!), 'the mesh output is a binary glTF'), report: report! };
}
export function sceneDone(w: World, file: string, extra: Line = {}): Promise<Imported> {
  const key = `${w.tmp}|${file}|${JSON.stringify(extra)}`;
  if (!imports.has(key)) imports.set(key, importOnce(w, file, extra));
  return imports.get(key)!;
}

export async function sceneRefused(w: World, file: string): Promise<string> {
  const before = kept(w);
  const o = await importScene(w, file);
  console.log(`${file}: ${o.text.slice(0, 600)}`);
  expect(o.value['status'], `${file} is refused: ${o.text.slice(0, 900)}`).toBe('refused');
  expect(Object.keys(outputsOf(o)), `${file} returns no output`).toEqual([]);
  expect(kept(w), `${file} keeps nothing in the evidence store`).toEqual(before);
  return refusalOf(o).reason;
}

export async function plantFails(w: World, file: string, extra: Line, names: readonly string[]): Promise<string> {
  expect(w.plant, 'the hub runs a planted importer').not.toBeNull();
  const before = kept(w);
  const o = await importScene(w, file, extra);
  console.log(`planted ${w.plant}, ${file} ${show(extra)}: ${o.text.slice(0, 900)}`);
  expect(o.value['status'], `the planted ${w.plant} import of ${file} fails: ${o.text.slice(0, 900)}`).toBe('failed');
  expect(o.value['check'], `it fails the output check import.scene: ${o.text.slice(0, 900)}`).toBe('import.scene');
  const reason = refusalOf(o).reason;
  for (const n of names) expect(reason.includes(n), `its reason names ${n}: ${reason.slice(0, 900)}`).toBe(true);
  expect(kept(w), 'nothing is kept in the evidence store').toEqual(before);
  return reason;
}

