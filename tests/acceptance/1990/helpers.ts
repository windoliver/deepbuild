import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore, type License } from '../../../packages/evidence/src/index.ts';
import type { Answer, Route } from './twins.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const PRIVATE_RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export const ALEMBIC_PREFIX = '/opt/homebrew';
export const WRITER = fileURLToPath(new URL('./alembic-writer.cpp', import.meta.url));
export const TIMEOUT = 3_600_000;
export const ABC_TOOL = 'abc-convert@1.8.12';
export const AC1 = 'AC1 #1990.8c593dd7';
export const AC2 = 'AC2 #1990.dc86c6af';
export const AC3 = 'AC3 #1990.5403c12c';
export const LICENSE: License = { name: 'CC-BY-4.0 by the fixture author', allows: ['export', 'report'] };

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };
const homeless = (text: string): string => text.split(homedir()).join('~');

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1990-'));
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
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' };
}
function plainEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|PORT$)/.test(key)) env[key] = value;
  return env;
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => homeless(`exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`);

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

function firstLine(child: ChildProcess, waitMs: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    let out = '';
    const timer = setTimeout(() => resolve(undefined), waitMs);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(out.split('\n')[0]!); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
}

export type Fixture = 'cloth' | 'blob' | 'mixed';
export interface AlembicFile { name: string; fixture: Fixture }

export async function writeAlembicFiles(files: AlembicFile[]): Promise<Record<string, Buffer>> {
  if (!existsSync(join(ALEMBIC_PREFIX, 'include', 'Alembic', 'AbcGeom', 'All.h')) || !existsSync(join(ALEMBIC_PREFIX, 'lib', 'libAlembic.dylib'))) {
    throw Error(`BLOCKED: no Alembic library under ${ALEMBIC_PREFIX} (include/Alembic and lib/libAlembic.dylib) to write the test's Alembic files; this is not a pass`);
  }
  const dir = tempDir();
  const writer = join(dir, 'alembic-writer');
  const built = await runProgram('/usr/bin/clang++', ['-std=c++17', '-O1', `-I${ALEMBIC_PREFIX}/include`, `-L${ALEMBIC_PREFIX}/lib`, WRITER, '-lAlembic', '-o', writer], { cwd: dir, env: plainEnv(), timeoutMs: 600_000 });
  if (built.code !== 0) throw Error(`BLOCKED: the Alembic writer didn't build against ${ALEMBIC_PREFIX}: ${shown(built)}; this is not a pass`);
  const out: Record<string, Buffer> = {};
  for (const f of files) {
    const path = join(dir, f.name);
    const wrote = await runProgram(writer, [f.fixture, path, `acceptance 1990 ${f.name}`], { cwd: dir, env: plainEnv(), timeoutMs: 120_000 });
    if (wrote.code !== 0) throw Error(`BLOCKED: the Alembic writer didn't write ${f.name}: ${shown(wrote)}; this is not a pass`);
    out[f.name] = readFileSync(path);
  }
  return out;
}

async function startHub(home: string, confirm: string): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: { ...childEnv(home), DEEP_HUB_TEST_CONFIRM: confirm }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const line = await firstLine(child, 300_000);
  if (parse(line ?? '')?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${String(line).slice(0, 500)} ${err.slice(-1500)}`);
  }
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

export interface Proxy { url: string; plants: Map<string, Route> }

async function startPrivateRunner(): Promise<string> {
  if (!existsSync(join(PRIVATE_RUNNER, 'serve.mjs'))) throw Error(`BLOCKED: no private runner at ${homeless(PRIVATE_RUNNER)} (serve.mjs is missing); this is not a pass`);
  const child = spawn(NODE, [join(PRIVATE_RUNNER, 'serve.mjs')], { cwd: PRIVATE_RUNNER, env: plainEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.add(child.pid);
  child.stderr!.resume();
  const line = await firstLine(child, 60_000);
  const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(line ?? '')?.[1];
  if (!url) throw Error(`BLOCKED: the private runner didn't start: it printed ${JSON.stringify(line)}`);
  return url;
}

async function startProxy(runner: string, plants: Map<string, Route>): Promise<Proxy> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', async () => {
      const reply = (a: Answer) => { res.writeHead(a.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(a.body)); };
      try {
        const path = req.url ?? '';
        if (req.method === 'GET') { const r = await fetch(`${runner}${path}`); return reply({ status: r.status, body: parse(await r.text()) ?? {} }); }
        const forward = async (body: Line): Promise<Answer> => {
          const r = await fetch(`${runner}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
          return { status: r.status, body: parse(await r.text()) ?? {} };
        };
        const body = parse(Buffer.concat(chunks).toString('utf8')) ?? {};
        const plant = plants.get(sha256(fromB64(body.inputs?.file)));
        return reply(plant ? await plant(body, forward) : await forward(body));
      } catch (e) { return reply({ status: 500, body: { error: e instanceof Error ? e.message : String(e) } }); }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  return { url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`, plants };
}

export interface Source { name: string; bytes: Uint8Array; plant?: Route }
export interface World { tmp: string; home: string; project: string; mcp: Mcp; evidence: string; held: string[]; joined: string[]; sources: Record<string, string> }

async function seedYourFiles(home: string, files: Source[]): Promise<Record<string, string>> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const you = store.connect({ role: 'you', via: 'drop' });
  const shas: Record<string, string> = {};
  for (const f of files) {
    const put = await you.put({ bytes: f.bytes, kind: 'file', source: f.name, redaction: 'unknown', license: LICENSE });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your source file ${f.name}: ${put.reason}`);
    shas[f.name] = put.evidence.sha256;
  }
  return shas;
}

export async function openWorld(files: Source[]): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  const hook = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook');
  if (!existsSync(hook)) throw Error(`BLOCKED: ${hook} is missing; build it with \`cargo build --locked -p deep-hook\` first; this is not a pass`);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const sources = await seedYourFiles(home, files);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, join(tmp, 'confirm'));
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1990', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const assetTools = await runProgram(NODE, [CLI, 'install', ASSET_TOOLS], { cwd: project, env: childEnv(home), timeoutMs: 1_800_000 });
  expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
  const runner = await startPrivateRunner();
  const report = (await (await fetch(`${runner}/report`)).json()) as Line;
  const held = Array.isArray(report.capabilities) ? report.capabilities.map(String) : [];
  const plants = new Map<string, Route>();
  for (const f of files) if (f.plant) plants.set(sources[f.name]!, f.plant);
  const proxy = await startProxy(runner, plants);
  const pluginDir = join(tmp, 'private-runner-plugin');
  const wrote = await runProgram(NODE, [join(PRIVATE_RUNNER, 'plugin.mjs'), proxy.url, pluginDir], { cwd: PRIVATE_RUNNER, env: { ...childEnv(home), PWD: REPO }, timeoutMs: 120_000 });
  expect(wrote.code, `the private runner writes its plug-in: ${shown(wrote)}`).toBe(0);
  const installed = await runProgram(NODE, [CLI, 'install', pluginDir], { cwd: project, env: childEnv(home), timeoutMs: 1_800_000 });
  expect(installed.code, `deep install of the private runner's plug-in, joining ${wrote.stdout.trim()} to convert at run {url}, loads it: ${shown(installed)}`).toBe(0);
  const w: World = { tmp, home, project, mcp, evidence: join(home, '.deepbuild', 'evidence'), held, joined: wrote.stdout.trim().split(/\s+/), sources };
  return w;
}

export function abcToolOrBlocked(w: World): void {
  if (!w.held.includes(ABC_TOOL)) throw Error(`BLOCKED: the private runner at ${homeless(PRIVATE_RUNNER)} doesn't hold ${ABC_TOOL} (its report lists ${w.held.join(', ') || 'nothing'}); this is not a pass`);
  if (!w.joined.includes(ABC_TOOL)) throw Error(`BLOCKED: the private runner's plug-in leaves ${ABC_TOOL} out of convert (it joins ${w.joined.join(', ')}): the checkout gives convert no Alembic qualification fixture; this is not a pass`);
}

export interface Outcome { isError: boolean; value: Line; text: string }
export async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export const convertAlembic = (w: World, file: string): Promise<Outcome> =>
  deepJob(w, { op: 'run', kind: 'convert', tool: ABC_TOOL, params: JSON.stringify({ from: 'abc', to: 'glb' }), inputs: [{ name: 'file', sha256: w.sources[file]! }] });

export function output(o: Outcome, name: string): Line {
  const out = isObject(o.value.outputs) ? o.value.outputs[name] : undefined;
  return isObject(out) ? out : {};
}
export function stored(w: World, sha: unknown): Buffer | null {
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
export function storedReceipt(w: World, o: Outcome): Line {
  const bytes = stored(w, output(o, 'receipt').sha256);
  const written = bytes ? parse(bytes.toString('utf8')) : undefined;
  return written ?? (isObject(o.value.receipt) ? o.value.receipt : {});
}
export function storedGlbs(w: World): string[] {
  if (!existsSync(w.evidence)) return [];
  const found: string[] = [];
  for (const prefix of readdirSync(w.evidence).filter((d) => /^[0-9a-f]{2}$/.test(d))) {
    for (const rest of readdirSync(join(w.evidence, prefix)).filter((f) => /^[0-9a-f]{62}$/.test(f))) {
      const bytes = readFileSync(join(w.evidence, prefix, rest));
      if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x46546c67) found.push(`${prefix}${rest}`);
    }
  }
  return found.sort();
}
