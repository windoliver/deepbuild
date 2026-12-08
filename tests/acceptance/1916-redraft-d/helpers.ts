import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const AC2 = 'AC2 #1916.6c477da2';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const TIMEOUT = 3_600_000;
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
export const STL = readFileSync(join(ASSET_TOOLS, 'fixtures', 'convert', 'bracket.stl'));

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
const owned = new Set<number>();
const servers: Server[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1916d-'));
  made.push(dir);
  return dir;
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const s of servers.splice(0)) s.close();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

export function deepShow(features: string): string {
  const built = spawnSync('cargo', ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show', '--features', features], { cwd: REPO, env: { ...process.env, CARGO_TARGET_DIR: TARGET }, encoding: 'utf8', timeout: TIMEOUT });
  if (built.error) throw Error(`BLOCKED: cargo could not run: ${built.error.message}; this is not a pass`);
  expect(built.status, `deep-show builds with --features ${features}: ${built.stderr.slice(-1500)}`).toBe(0);
  const bin = join(tempDir(), `deep-show-${features.replace(/,/g, '+')}`);
  copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  return bin;
}

export function showRun(bin: string, scenario: Line): Line[] {
  const r = spawnSync(bin, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', timeout: 600_000, killSignal: 'SIGKILL' });
  expect(r.status, `deep-show run exits 0: ${r.stdout.slice(0, 800)} ${r.stderr.slice(-1500)}`).toBe(0);
  const answer = parse(r.stdout.split('\n').find((l) => l !== '') ?? '');
  expect(answer?.ok, `deep-show run answers the scenario: ${r.stdout.slice(0, 1500)}`).toBe(true);
  return (answer!.replies as Line[]);
}

export function documentScenario(evidence: string, doc: string, document: Line, claim: string, requirement: string, check: Line): Line {
  const session = 'sess-1916d';
  const step = 35_280_000;
  return {
    evidence,
    sessions: { [session]: { thread: 'thread-1916d', name: 'Test agent: an asset check', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 640, 360] } }, docs: { [doc]: { panel: 'main' } }, clock: { refresh_hz: 60, lead: 0, check: 0 },
    claims: { [claim]: { session, deliverables: [doc], requirements: [{ id: requirement, check }] } },
    calls: [
      { call: 'deep_show', session, doc, document, include: ['issues'], at: step },
      { call: 'verdict', claim, at: 2 * step },
    ],
  };
}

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
function runProgram(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), 1_800_000);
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

export const CONVERT_TOOL = 'stand-in-convert@1.0.0';
export const IMPORTER = 'stand-in-import@1.0.0';
export const MISCOUNTING_IMPORTER = 'stand-in-import-miscount@1.0.0';

function stlTriangles(text: string): number[][] {
  const v = [...text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
  return v.map(([x, y, z]) => [x! / 1000, z! / 1000, -y! / 1000]);
}
function glb(name: string, positions: number[][]): Buffer {
  const bin = Buffer.alloc(positions.length * 12);
  positions.forEach((p, i) => p.forEach((c, k) => bin.writeFloatLE(c, i * 12 + k * 4)));
  const min = [0, 1, 2].map((k) => Math.min(...positions.map((p) => Math.fround(p[k]!))));
  const max = [0, 1, 2].map((k) => Math.max(...positions.map((p) => Math.fround(p[k]!))));
  const json = {
    asset: { version: '2.0', generator: 'stand-in convert for the #1916 suite' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: positions.length, type: 'VEC3', min, max }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }], buffers: [{ byteLength: bin.length }],
  };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([header, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]);
}
function importReport(importer: string, bytes: Buffer, miscount: boolean): { report: Line; log: string } {
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) as Line;
  const meshes = (json.meshes as Line[]).map((m) => ({ name: m.name, triangles: (m.primitives as Line[]).reduce((s, p) => s + Math.floor(json.accessors[p.attributes.POSITION].count / 3), 0) - (miscount ? 1 : 0) }));
  const report = { importer, meshes, materials: (json.materials ?? []).length, skins: (json.skins ?? []).length, animations: (json.animations ?? []).length, errors: [], warnings: [] };
  return { report, log: `${importer}: read ${meshes.length} mesh, ${meshes.reduce((s, m) => s + m.triangles, 0)} triangles\n` };
}

export interface RunnerCall { path: string; params: Line; files: string[] }
export interface Runner { url: string; host: string; calls: RunnerCall[] }

async function startRunner(): Promise<Runner> {
  const calls: RunnerCall[] = [];
  const answer = (path: string, body: Line): Line => {
    const file = Buffer.from(String(body.inputs?.file ?? ''), 'base64');
    calls.push({ path, params: body.params ?? {}, files: [sha256(file)] });
    if (path === '/convert') {
      const name = /^solid\s+(\S+)/.exec(file.toString('utf8'))?.[1] ?? 'object';
      const receipt = { contents: [{ path: name, kind: 'object', state: 'kept', why: 'the STL solid, read as one mesh in metres with +Y up' }] };
      return { outputs: { mesh: glb(name, stlTriangles(file.toString('utf8'))).toString('base64'), receipt: Buffer.from(JSON.stringify(receipt)).toString('base64') } };
    }
    const miscount = path === '/import/miscount';
    const { report, log } = importReport(miscount ? MISCOUNTING_IMPORTER : IMPORTER, file, miscount);
    return { outputs: { report: Buffer.from(JSON.stringify(report)).toString('base64'), log: Buffer.from(log).toString('base64') } };
  };
  const server = createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8').on('data', (d: string) => (body += d)).on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities: [] })); return; }
      try { res.end(JSON.stringify(answer(req.url ?? '', JSON.parse(body) as Line))); } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: String(e) })); }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}`, host: `127.0.0.1:${port}`, calls };
}

function runnerPlugin(dir: string, runner: Runner): string {
  mkdirSync(dir, { recursive: true });
  const tools = [
    { kind: 'convert', tool: CONVERT_TOOL, params: { type: 'object', properties: { from: { enum: ['stl'] } }, required: ['from'], additionalProperties: true }, run: { url: `${runner.url}/convert` }, outputs: ['mesh', 'receipt'] },
    { kind: 'import.headless', tool: IMPORTER, params: { type: 'object' }, run: { url: `${runner.url}/import/truthful` } },
    { kind: 'import.headless', tool: MISCOUNTING_IMPORTER, params: { type: 'object' }, run: { url: `${runner.url}/import/miscount` } },
  ];
  writeFileSync(join(dir, 'tools.json'), `${JSON.stringify(tools)}\n`);
  writeFileSync(join(dir, 'index.ts'), [
    "import { readFileSync } from 'node:fs';",
    "const tools = JSON.parse(readFileSync(new URL('./tools.json', import.meta.url), 'utf8'));",
    'export default async function (deep: any): Promise<void> {',
    '  for (const { kind, ...tool } of tools) await deep.registerJobTool(kind, tool);',
    '}',
    '',
  ].join('\n'));
  const manifest: Line = {
    id: 'test/stand-in-runner', version: '1.0.0', digest: '',
    job_tools: tools.map((t) => ({ kind: t.kind, tool: t.tool, host: runner.host })),
    requires: { preview: ['deep.registerJobTool'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export interface World { mcp: Mcp; evidence: string; runner: Runner; stl: string }

export async function openWorld(): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  if (!existsSync(join(TARGET, 'debug', 'deep-hook'))) throw Error('BLOCKED: deep-hook is missing; build it with `cargo build --locked -p deep-hook` first; this is not a pass');
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(project);
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const put = await store.connect({ role: 'you', via: 'drop' }).put({ bytes: STL, kind: 'file', source: 'bracket.stl', redaction: 'unknown', license: { name: 'yours', allows: [] } });
  if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused bracket.stl: ${put.reason}`);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const hub = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (hub.pid) owned.add(hub.pid);
  hub.stderr!.resume();
  const ready = await firstLine(hub, 300_000);
  if (parse(ready ?? '')?.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${String(ready).slice(0, 500)}`);
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1916-redraft-d', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const env = childEnv(home);
  const assetTools = await runProgram([CLI, 'install', ASSET_TOOLS], project, env);
  expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
  const runner = await startRunner();
  const plugin = await runProgram([CLI, 'install', runnerPlugin(join(tmp, 'runner-plugin'), runner)], project, env);
  expect(plugin.code, `deep install of the stand-in runner's plug-in joins its tools to convert and import.headless at run {url}: ${shown(plugin)}`).toBe(0);
  return { mcp, evidence: join(home, '.deepbuild', 'evidence'), runner, stl: put.evidence.sha256 };
}

export async function deepJob(w: World, args: Line): Promise<Line> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { refusal: reply.error };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  return (result.structuredContent ?? parse(text) ?? { text }) as Line;
}

export function stored(w: World, sha: unknown): Buffer | null {
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
