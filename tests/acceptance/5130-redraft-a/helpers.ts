import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type net from 'node:net';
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
export const TIMEOUT = 1_200_000;
export const LICENSE: License = { name: 'CC-BY-4.0 by the fixture author', allows: ['export', 'report'] };

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh5130ra-'));
  made.push(dir);
  return dir;
}
const owned = new Map<number, ChildProcess>();
const servers: http.Server[] = [];
function own(child: ChildProcess): void {
  if (!child.pid) return;
  owned.set(child.pid, child);
  child.on('exit', () => owned.delete(child.pid!));
}
function exited(child: ChildProcess, ms: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms); // deadline: bounds the wait for a child we stopped to exit
    child.once('exit', () => { clearTimeout(timer); resolve(true); });
  });
}
afterAll(async () => {
  for (const s of servers.splice(0)) s.close();
  const children = [...owned.values()];
  for (const c of children) try { c.kill('SIGTERM'); } catch { }
  const ended = await Promise.all(children.map((c) => exited(c, 5000)));
  children.forEach((c, i) => { if (!ended[i]) try { c.kill('SIGKILL'); } catch { } });
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|PLANT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' };
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

function runProgram(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), 900_000); // deadline: bounds one deep install
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

function firstLine(child: ChildProcess, waitMs: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    let out = '';
    const timer = setTimeout(() => resolve(undefined), waitMs); // deadline: bounds the wait for the hub's ready line
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(out.split('\n')[0]!); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
}

async function startHub(home: string, confirm: string): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: { ...childEnv(home), DEEP_HUB_TEST_CONFIRM: confirm }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const line = await firstLine(child, 300_000);
  if (parse(line ?? '')?.ready !== true) {
    try { child.kill('SIGKILL'); } catch { }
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
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs); // deadline: bounds the wait for deep mcp's reply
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

export interface Converted { mesh: Buffer; receipt: Buffer }
export interface Served { tool: string; path: string; wrote: Buffer[] }
interface ToolServer { url: string; host: string; routes: Record<string, (file: Buffer) => Converted> }

async function startToolServer(): Promise<ToolServer> {
  const tools: ToolServer = { url: '', host: '', routes: {} };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      const reply = (status: number, body: Line) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.method === 'GET' && req.url === '/report') return reply(200, { weights: [], capabilities: [] });
      const route = req.method === 'POST' ? tools.routes[req.url ?? ''] : undefined;
      if (!route) return reply(404, { error: `no tool at ${req.method} ${req.url}` });
      const body = parse(Buffer.concat(chunks).toString('utf8')) ?? {};
      const file = typeof body.inputs?.file === 'string' ? Buffer.from(body.inputs.file, 'base64') : Buffer.alloc(0);
      try {
        const out = route(file);
        return reply(200, { outputs: { mesh: out.mesh.toString('base64'), receipt: out.receipt.toString('base64') } });
      } catch (e) {
        return reply(422, { refused: `can't read the file (sha256 ${sha256(file)}, ${file.length} bytes): ${e instanceof Error ? e.message : String(e)}` });
      }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as net.AddressInfo).port;
  tools.host = `127.0.0.1:${port}`;
  tools.url = `http://127.0.0.1:${port}`;
  return tools;
}

export interface Source { name: string; bytes: Uint8Array }
export interface World { tmp: string; home: string; project: string; mcp: Mcp; evidence: string; tools: ToolServer; sources: Record<string, string> }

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
  if (!existsSync(CLI)) throw Error('BLOCKED: packages/cli/dist/main.js is missing; build it with `npm run build --workspaces` first; this is not a pass');
  const hook = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook');
  if (!existsSync(hook)) throw Error('BLOCKED: target/debug/deep-hook is missing; build it with `cargo build --locked -p deep-hook` first; this is not a pass');
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const sources = await seedYourFiles(home, files);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, join(tmp, 'confirm'));
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  own(child);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-5130', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const assetTools = await runProgram([CLI, 'install', ASSET_TOOLS], project, childEnv(home));
  expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
  const tools = await startToolServer();
  return { tmp, home, project, mcp, evidence: join(home, '.deepbuild', 'evidence'), tools, sources };
}

export function serve(w: World, tool: string, convert: (file: Buffer) => Converted): Served {
  const served: Served = { tool, path: `/${tool.replace(/\W/g, '-')}`, wrote: [] };
  w.tools.routes[served.path] = (file) => {
    const out = convert(file);
    served.wrote.push(out.mesh);
    return out;
  };
  return served;
}

export function installTools(w: World, from: string, tools: Served[]): Promise<Ran> {
  const dir = join(w.tmp, 'plugin-lwo-tools');
  mkdirSync(dir, { recursive: true });
  const probes = tools.map((t) => ({ kind: 'convert', descriptor: { tool: t.tool, params: { type: 'object', properties: { from: { enum: [from] } }, required: ['from'], additionalProperties: true }, run: { url: `${w.tools.url}${t.path}` }, outputs: ['mesh', 'receipt'], qualification: {} } }));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify(probes, null, 2)}\n`);
  writeFileSync(join(dir, 'index.ts'), [
    "import { readFileSync } from 'node:fs';",
    '',
    "const probes: { kind: string; descriptor: Record<string, unknown> }[] = JSON.parse(readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));",
    '',
    'export default async function (deep: any): Promise<void> {',
    '  for (const probe of probes) await deep.registerJobTool(probe.kind, probe.descriptor);',
    '}',
    '',
  ].join('\n'));
  const manifest: Line = { id: 'test/lwo-tools', version: '1.0.0', digest: `d1:${'0'.repeat(64)}`, job_tools: tools.map((t) => ({ kind: 'convert', tool: t.tool, host: w.tools.host })), requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return runProgram([CLI, 'install', dir], w.project, childEnv(w.home));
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

export async function convertTools(w: World): Promise<string[]> {
  const kinds = await deepJob(w, { op: 'list' });
  const convert = Array.isArray(kinds.value.kinds) ? (kinds.value.kinds as Line[]).find((k) => k.kind === 'convert') : undefined;
  return Array.isArray(convert?.tools) ? (convert.tools as Line[]).map((t) => String(t.tool)) : [];
}

export const convertIn = (w: World, tool: string, params: Line, file: string): Promise<Outcome> =>
  deepJob(w, { op: 'run', kind: 'convert', tool, params: JSON.stringify(params), inputs: [{ name: 'file', sha256: w.sources[file]! }] });

export function stored(w: World, sha: string): Buffer | undefined {
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return /^[0-9a-f]{64}$/.test(sha) && existsSync(path) ? readFileSync(path) : undefined;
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
