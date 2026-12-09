import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 1_800_000;
export const AC2 = 'AC2 #1916.6c477da2';

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
const owned = new Set<number>();
const servers: http.Server[] = [];
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const s of servers.splice(0)) s.close();
  for (const pid of owned) try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch { } }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}, 60_000);

function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1916b-'));
  made.push(dir);
  return dir;
}

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;
function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs?: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? TIMEOUT);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

interface HubProcess { socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  }
  return { socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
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
async function startMcp(home: string, cwd: string): Promise<Mcp> {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1916-redraft-b', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; project: string; evidence: string; hub: HubProcess; mcp: Mcp }

async function seedChosenFile(home: string, bytes: Uint8Array): Promise<string> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const put = await store.connect({ role: 'you', via: 'picker' }).put({ bytes, kind: 'file', source: 'picker:two-parts.obj', redaction: 'complete', license: { name: 'yours', allows: ['export', 'report', 'post'] } });
  if (put.status !== 'stored') throw Error(`BLOCKED: the store refused the source file you chose: ${show(put)}`);
  return put.evidence.sha256;
}

export async function openWorld(chosen: Uint8Array): Promise<{ w: World; chosen: string }> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; run \`npm run build --workspaces\` first; this is not a pass`);
  for (const bin of ['deep-hook', 'deep-evidence']) {
    if (!existsSync(join(REPO, 'target', 'debug', bin))) throw Error(`BLOCKED: target/debug/${bin} is missing; build it with \`scripts/lease cargo build --locked -p ${bin}\`; this is not a pass`);
  }
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const sha = await seedChosenFile(home, chosen);
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const mcp = await startMcp(home, project);
  return { w: { tmp, home, project, evidence: join(home, '.deepbuild', 'evidence'), hub, mcp }, chosen: sha };
}

export const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

export async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export async function toolsOf(w: World, kind: string): Promise<string[]> {
  const listed = await deepJob(w, { op: 'list' });
  const kinds = Array.isArray(listed.value.kinds) ? (listed.value.kinds as Line[]) : [];
  const k = kinds.find((x) => x.kind === kind);
  if (!k) return [];
  return Array.isArray(k.tools) ? (k.tools as Line[]).map((t) => String(t.tool)) : [];
}

export interface JobRun { status: string; outcome: Outcome; outputs: Record<string, string> }
export async function runJob(w: World, kind: string, tool: string, params: Line, file: string): Promise<JobRun> {
  const outcome = await deepJob(w, { op: 'run', kind, tool, params: JSON.stringify(params), inputs: [{ name: 'file', sha256: file }] });
  const outputs = isObject(outcome.value.outputs) ? Object.fromEntries(Object.entries(outcome.value.outputs as Line).map(([n, o]) => [n, String((o as Line)?.sha256 ?? '')])) : {};
  return { status: String(outcome.value.status ?? (outcome.isError ? 'error' : '')), outcome, outputs };
}
export const brief = (r: JobRun): string => `status ${r.status}; reply ${r.outcome.text.slice(0, 1800)}`;

export function storedFile(w: World, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

const RUNNER_INDEX = [
  "import { readFileSync } from 'node:fs';",
  '',
  "const tools = JSON.parse(readFileSync(new URL('./tools.json', import.meta.url), 'utf8'));",
  '',
  'export default async function (deep: any): Promise<void> {',
  '  for (const t of tools) await deep.registerJobTool(t.kind, t.descriptor);',
  '}',
  '',
].join('\n');

export interface RunnerTool { kind: string; tool: string; path: string; outputs: string[] }
export async function installRunnerPlugin(w: World, id: string, host: string, tools: RunnerTool[]): Promise<Ran> {
  const dir = join(w.tmp, `plugin-${id.replace(/\W/g, '-')}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), RUNNER_INDEX);
  writeFileSync(join(dir, 'tools.json'), `${JSON.stringify(tools.map((t) => ({ kind: t.kind, descriptor: { tool: t.tool, params: { type: 'object' }, run: { url: `http://${host}${t.path}` }, outputs: t.outputs, qualification: {} } })), null, 2)}\n`);
  const manifest = { id, version: '1.0.0', job_tools: tools.map((t) => ({ kind: t.kind, tool: t.tool, host })), requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: 'd1:0' }, null, 2)}\n`);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  return install(w, dir);
}

export interface Call { path: string; params: Line; file: string; answered: Record<string, Buffer> }
export type Answer = (params: Line, file: Buffer) => Record<string, Buffer>;
export interface Runner { host: string; calls: Call[] }
export async function startRunner(routes: Record<string, Answer>): Promise<Runner> {
  const calls: Call[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      const path = (req.url ?? '/').split('?')[0]!;
      if (req.method === 'GET' && path === '/report') { res.end(JSON.stringify({ weights: [], capabilities: [] })); return; }
      const route = routes[path];
      const body = parse(Buffer.concat(chunks).toString('utf8'));
      if (req.method !== 'POST' || !route || !body || typeof body.inputs?.file !== 'string') { res.statusCode = 404; res.end(JSON.stringify({ error: `no ${req.method} ${path} with {params, inputs: {file}} here` })); return; }
      const file = Buffer.from(body.inputs.file, 'base64');
      try {
        const answered = route(isObject(body.params) ? body.params : {}, file);
        calls.push({ path, params: body.params, file: sha256(file), answered });
        res.end(JSON.stringify({ outputs: Object.fromEntries(Object.entries(answered).map(([n, b]) => [n, b.toString('base64')])) }));
      } catch (e) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: message(e) }));
      }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  return { host: `127.0.0.1:${(server.address() as net.AddressInfo).port}`, calls };
}

