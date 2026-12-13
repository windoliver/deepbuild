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
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #1988.e6b479f7';
export const AC2 = 'AC2 #1988.d5a8beb9';

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1988-'));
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

function withoutGit(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_')) env[key] = value;
  return env;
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

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number; input?: string }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: [o.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    if (o.input !== undefined) { child.stdin!.on('error', () => undefined); child.stdin!.end(o.input); }
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

function firstLine(child: ChildProcess, timeoutMs: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    let out = '';
    const timer = setTimeout(() => resolve(undefined), timeoutMs);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(out.split('\n')[0]!); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
}

interface HubProcess { pid: number; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const line = await firstLine(child, 300_000);
  if (parse(line ?? '')?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${String(line).slice(0, 500)} ${err.slice(-1500)}`);
  }
  return { pid: child.pid!, child };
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

export interface World { tmp: string; home: string; project: string; mcp: Mcp; evidence: string }
export interface YourFile { name: string; bytes: Uint8Array; license: License }

async function seedYourFiles(home: string, files: YourFile[]): Promise<string[]> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const writer = store.connect({ role: 'you', via: 'drop' });
  const shas: string[] = [];
  for (const f of files) {
    const put = await writer.put({ bytes: f.bytes, kind: 'file', source: f.name, redaction: 'unknown', license: f.license });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your file ${f.name}: ${put.reason}`);
    shas.push(put.evidence.sha256);
  }
  return shas;
}

export async function openWorld(files: YourFile[]): Promise<{ w: World; shas: string[] }> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  const target = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
  for (const bin of ['deep-hook', 'deep-evidence']) {
    if (!existsSync(join(target, 'debug', bin))) throw Error(`BLOCKED: ${join(target, 'debug', bin)} is missing; build it with \`cargo build --locked -p deep-hook -p deep-evidence\` first; this is not a pass`);
  }
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const shas = await seedYourFiles(home, files);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1988', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return { w: { tmp, home, project, mcp, evidence: join(home, '.deepbuild', 'evidence') }, shas };
}

export const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

export interface Outcome { isError: boolean; value: Line; text: string }
export async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export async function kindsListed(w: World): Promise<Line[]> {
  const l = await deepJob(w, { op: 'list' });
  if (l.isError || !Array.isArray(l.value.kinds)) return expect.fail(`deep_job {op: list} gave no kinds: ${l.text.slice(0, 900)}`);
  return l.value.kinds as Line[];
}

export const runJob = (w: World, kind: string, tool: string, params: Line, inputs: { name: string; sha256: string }[]): Promise<Outcome> =>
  deepJob(w, { op: 'run', kind, tool, params: JSON.stringify(params), inputs });

export function outputEntry(o: Outcome, name: string): Line | undefined {
  const out = isObject(o.value.outputs) ? o.value.outputs[name] : undefined;
  return isObject(out) ? out : undefined;
}
export function stored(w: World, sha: unknown): Buffer | null {
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
export function storedFilesWhere(w: World, holds: (bytes: Buffer) => boolean): string[] {
  const found: string[] = [];
  for (const prefix of existsSync(w.evidence) ? readdirSync(w.evidence) : []) {
    if (!/^[0-9a-f]{2}$/.test(prefix)) continue;
    for (const rest of readdirSync(join(w.evidence, prefix))) {
      if (!/^[0-9a-f]{62}$/.test(rest)) continue;
      if (holds(readFileSync(join(w.evidence, prefix, rest)))) found.push(`${prefix}${rest}`);
    }
  }
  return found.sort();
}

export const PRIVATE_RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export interface PrivateRunner { url: string; capabilities: string[] }

export async function startPrivateRunner(tool: string): Promise<PrivateRunner> {
  const where = PRIVATE_RUNNER.replace(homedir(), '~');
  if (!existsSync(join(PRIVATE_RUNNER, 'serve.mjs')) || !existsSync(join(PRIVATE_RUNNER, 'plugin.mjs'))) {
    throw Error(`BLOCKED: no private runner at ${where} (serve.mjs and plugin.mjs); set DEEP_PRIVATE_RUNNER or install it there; this is not a pass`);
  }
  const env = withoutGit();
  delete env.PORT;
  const child = spawn(NODE, [join(PRIVATE_RUNNER, 'serve.mjs')], { cwd: PRIVATE_RUNNER, env, stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.add(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-4000)));
  const line = await firstLine(child, 120_000);
  const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\/?$/.exec(line?.trim() ?? '')?.[1];
  if (!url) throw Error(`BLOCKED: the private runner at ${where} didn't print "listening <url>": ${String(line)} ${err.slice(-1500)}; this is not a pass`);
  let report: Line | undefined;
  try { report = parse(await (await fetch(`${url}/report`)).text()); } catch (e) { throw Error(`BLOCKED: the private runner's GET /report failed: ${String(e)}; this is not a pass`); }
  const capabilities = Array.isArray(report?.capabilities) ? (report.capabilities as unknown[]).map(String) : [];
  if (!capabilities.includes(tool)) throw Error(`BLOCKED: the private runner at ${where} doesn't hold ${tool}; it holds ${capabilities.join(', ') || 'nothing'}; this is not a pass`);
  return { url, capabilities };
}

export async function installPrivateRunnerPlugin(w: World, runner: PrivateRunner): Promise<Ran> {
  const dir = join(w.tmp, 'private-runner-plugin');
  const wrote = await runProgram(NODE, [join(PRIVATE_RUNNER, 'plugin.mjs'), runner.url, dir], { cwd: PRIVATE_RUNNER, env: withoutGit(), timeoutMs: 120_000 });
  if (wrote.code !== 0) throw Error(`BLOCKED: the private runner's plugin.mjs didn't write its plug-in: ${shown(wrote)}; this is not a pass`);
  return install(w, dir);
}

export const b64 = (bytes: Uint8Array | string): string => Buffer.from(bytes).toString('base64');
export const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');

export interface PlantedTool { tool: string; path: string; convert: (file: Buffer) => Buffer }
export interface PlantedRunner { url: string; answered: Map<string, Buffer[]> }

export async function startPlantedRunner(tools: PlantedTool[]): Promise<PlantedRunner> {
  const runner: PlantedRunner = { url: '', answered: new Map(tools.map((t) => [t.tool, []])) };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities: tools.map((t) => t.tool) })); return; }
      const tool = tools.find((t) => t.path === req.url);
      if (req.method !== 'POST' || !tool) { res.statusCode = 404; res.end('{}'); return; }
      try {
        const body = parse(Buffer.concat(chunks).toString('utf8')) ?? {};
        const mesh = tool.convert(fromB64(body.inputs?.file));
        runner.answered.get(tool.tool)!.push(mesh);
        res.end(JSON.stringify({ outputs: { mesh: b64(mesh), receipt: b64(JSON.stringify({ tool: tool.tool })) } }));
      } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) })); }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  runner.url = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  return runner;
}

export async function installPlantedRunnerPlugin(w: World, runner: PlantedRunner, tools: PlantedTool[]): Promise<Ran> {
  const dir = join(w.tmp, 'planted-runner-plugin');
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
  const probes = tools.map((t) => ({ kind: 'convert', descriptor: { tool: t.tool, params: { type: 'object' }, run: { url: `${runner.url}${t.path}` }, needs: [t.tool], outputs: ['mesh', 'receipt'], qualification: {} } }));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify(probes, null, 2)}\n`);
  const manifest: Line = { id: 'test/planted-runner', version: '1.0.0', digest: '', requires: { preview: ['deep.registerJobTool'] }, job_tools: tools.map((t) => ({ kind: 'convert', tool: t.tool, host: new URL(runner.url).host })) };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return install(w, dir);
}

export const HUMANOID_REQUIRED = ['hips', 'spine', 'head', ...['upper_arm', 'lower_arm', 'hand', 'upper_leg', 'lower_leg', 'foot'].flatMap((b) => [`${b}_l`, `${b}_r`])];

export async function retargetClip(params: Line, inputs: { from: Buffer; to: Buffer; from_map: Buffer; to_map: Buffer }): Promise<{ clip?: Buffer | undefined; refused?: string; ran: Ran }> {
  const input = JSON.stringify({ params, inputs: Object.fromEntries(Object.entries(inputs).map(([n, b]) => [n, b64(b)])) });
  const ran = await runProgram(NODE, [join(ASSET_TOOLS, 'mesh', 'run-retarget.mjs')], { cwd: join(ASSET_TOOLS, 'mesh'), env: withoutGit(), timeoutMs: 600_000, input });
  const answer = parse(ran.stdout.trim().split('\n').pop() ?? '');
  if (typeof answer?.refused === 'string') return { refused: answer.refused, ran };
  return { clip: typeof answer?.outputs?.clip === 'string' ? fromB64(answer.outputs.clip) : undefined, ran };
}

export const FBX_TOOL = join(PRIVATE_RUNNER, 'fbx', 'fbx-convert');
export interface SdkReading { frame_rate: number; joints: { name: string; world: number[][] }[]; clips: { name: string; duration: number }[]; blend_shapes: { name: string; base: number[][]; deltas: number[][] }[] }

export async function sdkReading(fbxPath: string, seconds: string[]): Promise<SdkReading> {
  const where = FBX_TOOL.replace(homedir(), '~');
  if (!existsSync(FBX_TOOL)) throw Error(`BLOCKED: the pinned tool ${where} is missing, so there is no reading of the source to compare with; this is not a pass`);
  const ran = await runProgram(FBX_TOOL, ['--read', fbxPath, ...seconds], { cwd: dirname(fbxPath), env: withoutGit(), timeoutMs: 600_000 });
  const reading = parse(ran.stdout.trim().split('\n').pop() ?? '');
  if (ran.code !== 0 || !reading || !Array.isArray(reading.joints)) throw Error(`BLOCKED: the pinned tool's own reading (${where} --read) gave no reading of the source: ${shown(ran)}; this is not a pass`);
  return reading as SdkReading;
}
