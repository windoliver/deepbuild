import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore, type License } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const PRIVATE_RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #1989.ef22b55a';
export const MTLX_TOOL = 'mtlx-bake@1.39.6';

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };
const tilde = (path: string): string => path.replace(homedir(), '~');

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1989-'));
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

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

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

async function startHub(home: string, env: Record<string, string>): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const line = await firstLine(child, 300_000);
  if (parse(line ?? '')?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${String(line).slice(0, 500)} ${err.slice(-1500)}`);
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

export interface Source { name: string; bytes: Uint8Array; license: License }
export interface World { tmp: string; home: string; mcp: Mcp; evidence: string; sources: Record<string, string> }
export type PluginWriter = (dir: string) => Promise<void>;

async function seedYourFiles(home: string, files: Source[]): Promise<Record<string, string>> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const you = store.connect({ role: 'you', via: 'drop' });
  const shas: Record<string, string> = {};
  for (const f of files) {
    const put = await you.put({ bytes: f.bytes, kind: 'file', source: f.name, redaction: 'unknown', license: f.license });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your source file ${f.name}: ${put.reason}`);
    shas[f.name] = put.evidence.sha256;
  }
  return shas;
}

export async function privateRunnerHolding(tool: string): Promise<PluginWriter> {
  if (!existsSync(join(PRIVATE_RUNNER, 'serve.mjs'))) throw Error(`BLOCKED: no private runner at ${tilde(PRIVATE_RUNNER)} (serve.mjs is missing); this is not a pass`);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|PORT$)/.test(key)) env[key] = value;
  const child = spawn(NODE, [join(PRIVATE_RUNNER, 'serve.mjs')], { cwd: PRIVATE_RUNNER, env, stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.add(child.pid);
  child.stderr!.resume();
  const line = await firstLine(child, 60_000);
  const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(line ?? '')?.[1];
  if (!url) throw Error(`BLOCKED: the private runner didn't start: it printed ${JSON.stringify(line)}`);
  const report = (await (await fetch(`${url}/report`)).json()) as Line;
  const held: string[] = Array.isArray(report.capabilities) ? report.capabilities.map(String) : [];
  if (!held.includes(tool)) throw Error(`BLOCKED: the private runner at ${tilde(PRIVATE_RUNNER)} doesn't hold ${tool} (its report lists ${held.join(', ') || 'nothing'}); this is not a pass`);
  return async (dir) => {
    const wrote = await runProgram(NODE, [join(PRIVATE_RUNNER, 'plugin.mjs'), url, dir], { cwd: PRIVATE_RUNNER, env, timeoutMs: 120_000 });
    expect(wrote.code, `the private runner writes its plug-in: ${shown(wrote)}`).toBe(0);
  };
}

export type Handler = (body: Line) => Line;
export interface Planted { writer: PluginWriter; wrote: Buffer[] }
export async function plantedTool(tool: string, handler: Handler): Promise<Planted> {
  const wrote: Buffer[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities: [tool] })); return; }
      if (req.method !== 'POST' || req.url !== '/bake') { res.statusCode = 404; res.end('{}'); return; }
      try {
        const answer = handler(parse(Buffer.concat(chunks).toString('utf8')) ?? {});
        wrote.push(Buffer.from(String(answer.outputs.mesh), 'base64'));
        res.end(JSON.stringify(answer));
      } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) })); }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const host = `127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  const writer: PluginWriter = async (dir) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.ts'), [
      "import { readFileSync } from 'node:fs';",
      '',
      "const probes = JSON.parse(readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));",
      '',
      'export default async function (deep: any): Promise<void> {',
      '  for (const probe of probes) await deep.registerJobTool(probe.kind, probe.descriptor);',
      '}',
      '',
    ].join('\n'));
    writeFileSync(join(dir, 'probe.json'), `${JSON.stringify([{ kind: 'convert', descriptor: { tool, params: { type: 'object' }, run: { url: `http://${host}/bake` }, needs: [tool], outputs: ['mesh', 'receipt'], qualification: {} } }], null, 2)}\n`);
    const manifest: Line = { id: 'test/planted-baker', version: '1.0.0', digest: `d1:${'0'.repeat(64)}`, requires: { preview: ['deep.registerJobTool'] }, job_tools: [{ kind: 'convert', tool, host }] };
    writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    manifest.digest = packageDigest(dir);
    writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  };
  return { writer, wrote };
}

export async function openWorld(files: Source[], plugin: PluginWriter): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  const hook = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook');
  if (!existsSync(hook)) throw Error(`BLOCKED: ${hook} is missing; build it with \`cargo build --locked -p deep-hook -p deep-evidence\` first; this is not a pass`);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const sources = await seedYourFiles(home, files);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1989', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const env = childEnv(home);
  const assetTools = await runProgram(NODE, [CLI, 'install', ASSET_TOOLS], { cwd: project, env, timeoutMs: 1_800_000 });
  expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
  const pluginDir = join(tmp, 'runner-plugin');
  await plugin(pluginDir);
  const installed = await runProgram(NODE, [CLI, 'install', pluginDir], { cwd: project, env, timeoutMs: 1_800_000 });
  expect(installed.code, `deep install of the runner's plug-in joins its tool to convert at run {url}: ${shown(installed)}`).toBe(0);
  return { tmp, home, mcp, evidence: join(home, '.deepbuild', 'evidence'), sources };
}

export interface Outcome { isError: boolean; value: Line; text: string }
async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export function bakeMaterial(w: World, tool: string, mtlx: string, material: string, mesh: string, size: number): Promise<Outcome> {
  const onto = w.sources[mesh]!;
  return deepJob(w, {
    op: 'run', kind: 'convert', tool,
    params: JSON.stringify({ from: 'mtlx', to: 'glb', material, onto, size }),
    inputs: [{ name: 'file', sha256: w.sources[mtlx]! }, { name: 'onto', sha256: onto }],
  });
}

export function output(o: Outcome, name: string): Line {
  const out = isObject(o.value.outputs) ? o.value.outputs[name] : undefined;
  return isObject(out) ? out : {};
}
export function stored(w: World, sha: unknown): Buffer | null {
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
