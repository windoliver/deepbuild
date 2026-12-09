import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore, type License } from '../../../packages/evidence/src/index.ts';
import { PLANTED, type Answer, type Route } from './planted.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const PRIVATE_RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #1986.9d8f0f55';
export const AC2 = 'AC2 #1986.67d33593';
export const DECODE = 'gltf-decode@1.0.0';
export const FBX = 'fbx-convert@2020.3.7';
export const LICENSE: License = { name: 'CC-BY-4.0 by the fixture author', allows: ['export', 'report'] };

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1986p-'));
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
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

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

export interface Call { path: string; file: string; status: number; mesh: Buffer | undefined; receipt: Line | undefined }
export interface PlantedRunner { url: string; calls: Call[] }

async function startPrivateRunner(): Promise<string> {
  if (!existsSync(join(PRIVATE_RUNNER, 'serve.mjs'))) throw Error(`BLOCKED: no private runner at ${PRIVATE_RUNNER.replace(homedir(), '~')} (serve.mjs is missing); this is not a pass`);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|PORT$)/.test(key)) env[key] = value;
  const child = spawn(NODE, [join(PRIVATE_RUNNER, 'serve.mjs')], { cwd: PRIVATE_RUNNER, env, stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.add(child.pid);
  child.stderr!.resume();
  const line = await firstLine(child, 60_000);
  const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(line ?? '')?.[1];
  if (!url) throw Error(`BLOCKED: the private runner didn't start: it printed ${JSON.stringify(line)}`);
  return url;
}

async function startPlantedRunner(runner: string): Promise<PlantedRunner> {
  const planted: PlantedRunner = { url: '', calls: [] };
  const forwardTo = (path: string) => async (body: Line): Promise<Answer> => {
    const res = await fetch(`${runner}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: parse(await res.text()) ?? {} };
  };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', async () => {
      const reply = (a: Answer) => { res.writeHead(a.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(a.body)); };
      try {
        if (req.method === 'GET') { const r = await fetch(`${runner}${req.url ?? ''}`); return reply({ status: r.status, body: parse(await r.text()) ?? {} }); }
        const path = req.url ?? '';
        const body = parse(Buffer.concat(chunks).toString('utf8')) ?? {};
        const route: Route | undefined = PLANTED[path];
        const answer = route ? await route(body, forwardTo(path)) : await forwardTo(path)(body);
        const mesh = typeof answer.body.outputs?.mesh === 'string' ? fromB64(answer.body.outputs.mesh) : undefined;
        const receipt = typeof answer.body.outputs?.receipt === 'string' ? parse(fromB64(answer.body.outputs.receipt).toString('utf8')) : undefined;
        planted.calls.push({ path, file: sha256(fromB64(body.inputs?.file)), status: answer.status, mesh, receipt });
        return reply(answer);
      } catch (e) { return reply({ status: 500, body: { error: e instanceof Error ? e.message : String(e) } }); }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  planted.url = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  return planted;
}

export interface Source { name: string; bytes: Uint8Array }
export interface World { tmp: string; home: string; project: string; mcp: Mcp; evidence: string; planted: PlantedRunner; held: string[]; sources: Record<string, string>; joined: string[] }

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

export const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1986-redraft-planted', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const assetTools = await runProgram(NODE, [CLI, 'install', ASSET_TOOLS], { cwd: project, env: childEnv(home), timeoutMs: 1_800_000 });
  expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
  const runner = await startPrivateRunner();
  const report = (await (await fetch(`${runner}/report`)).json()) as Line;
  const held = Array.isArray(report.capabilities) ? report.capabilities.map(String) : [];
  const planted = await startPlantedRunner(runner);
  const pluginDir = join(tmp, 'private-runner-plugin');
  const wrote = await runProgram(NODE, [join(PRIVATE_RUNNER, 'plugin.mjs'), planted.url, pluginDir], { cwd: PRIVATE_RUNNER, env: childEnv(home), timeoutMs: 120_000 });
  expect(wrote.code, `the private runner writes the planted runner's plug-in: ${shown(wrote)}`).toBe(0);
  const w: World = { tmp, home, project, mcp, evidence: join(home, '.deepbuild', 'evidence'), planted, held, sources, joined: [] };
  const installed = await install(w, pluginDir);
  expect(installed.code, `deep install of the planted runner's plug-in, joining ${wrote.stdout.trim()} to convert at its url after qualification, loads it: ${shown(installed)}`).toBe(0);
  w.joined = await convertTools(w);
  return w;
}

export async function convertTools(w: World): Promise<string[]> {
  const kinds = await deepJob(w, { op: 'list' });
  const convert = Array.isArray(kinds.value.kinds) ? (kinds.value.kinds as Line[]).find((k) => k.kind === 'convert') : undefined;
  return Array.isArray(convert?.tools) ? (convert.tools as Line[]).map((t) => String(t.tool)) : [];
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

export const convertIn = (w: World, tool: string, params: Line, file: string, side: string[] = []): Promise<Outcome> =>
  deepJob(w, { op: 'run', kind: 'convert', tool, params: JSON.stringify(params), inputs: [{ name: 'file', sha256: w.sources[file]! }, ...side.map((s) => ({ name: 'side', sha256: w.sources[s]! }))] });

export function output(o: Outcome, name: string): Line {
  const out = isObject(o.value.outputs) ? o.value.outputs[name] : undefined;
  return isObject(out) ? out : {};
}
export function heldOrBlocked(w: World, tool: string): void {
  if (!w.held.includes(tool)) throw Error(`BLOCKED: the private runner at ${PRIVATE_RUNNER.replace(homedir(), '~')} doesn't hold ${tool} (its report lists ${w.held.join(', ') || 'nothing'}); this is not a pass`);
}

export const CWEBP = '/opt/homebrew/bin/cwebp';
export function losslessWebp(png: Buffer): Buffer {
  if (!existsSync(CWEBP)) throw Error(`BLOCKED: no WebP encoder at ${CWEBP}; this is not a pass`);
  const dir = tempDir();
  writeFileSync(join(dir, 'in.png'), png);
  const ran = spawnSync(CWEBP, ['-quiet', '-lossless', '-exact', join(dir, 'in.png'), '-o', join(dir, 'out.webp')], { encoding: 'utf8' });
  if (ran.status !== 0) throw Error(`BLOCKED: cwebp couldn't encode the 256 × 256 PNG losslessly: ${ran.stderr}`);
  return readFileSync(join(dir, 'out.webp'));
}

export function plantedAnswer(w: World, source: string): Call | undefined {
  return w.planted.calls.filter((c) => c.file === w.sources[source]).at(-1);
}
