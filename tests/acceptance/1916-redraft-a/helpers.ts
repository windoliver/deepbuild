import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;
export const AC2 = 'AC2 #1916.6c477da2';

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1916a-'));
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

interface HubProcess { pid: number; socket: string; root: string; child: ChildProcess }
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
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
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

export interface World { tmp: string; home: string; project: string; hub: HubProcess; mcp: Mcp; evidence: string }

async function seedYourFile(home: string, bytes: Uint8Array, source: string): Promise<string> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const put = await store.connect({ role: 'you', via: 'drop' }).put({ bytes, kind: 'file', source, redaction: 'unknown', license: { name: 'yours', allows: [] } });
  if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your source file: ${put.reason}`);
  return put.evidence.sha256;
}

export async function openWorld(source: { name: string; bytes: Uint8Array }): Promise<{ w: World; sourceSha: string }> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  const hook = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-hook');
  if (!existsSync(hook)) throw Error(`BLOCKED: ${hook} is missing; build it with \`cargo build --locked -p deep-hook\` first; this is not a pass`);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const sourceSha = await seedYourFile(home, source.bytes, source.name);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1916-redraft-a', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return { w: { tmp, home, project, hub, mcp, evidence: join(home, '.deepbuild', 'evidence') }, sourceSha };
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

export function outputSha(o: Outcome, name: string): string {
  const out = isObject(o.value.outputs) ? o.value.outputs[name] : undefined;
  return isObject(out) && typeof out.sha256 === 'string' ? out.sha256 : '';
}
export function stored(w: World, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

export interface RunnerTool { kind: string; tool: string; path: string; outputs?: string[] }
export async function installRunnerPlugin(w: World, id: string, host: string, url: string, tools: RunnerTool[]): Promise<Ran> {
  const dir = join(w.tmp, `plugin-${id.replace(/\W/g, '-')}`);
  mkdirSync(dir, { recursive: true });
  const probes = tools.map((t) => ({ kind: t.kind, descriptor: { tool: t.tool, params: { type: 'object' }, run: { url: `${url}${t.path}` }, ...(t.outputs ? { outputs: t.outputs } : {}) } }));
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
  const manifest: Line = {
    id, version: '1.0.0', digest: 'd1:0000000000000000000000000000000000000000000000000000000000000000',
    job_tools: tools.map((t) => ({ kind: t.kind, tool: t.tool, host })),
    requires: { preview: ['deep.registerJobTool'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return install(w, dir);
}

export interface Call { path: string; body: Line }
export type Answer = (call: Call) => { status: number; body: Line };
export interface Runner { host: string; url: string; calls: Call[]; capabilities: string[] }
export async function startRunner(capabilities: string[], answer: Answer): Promise<Runner> {
  const runner: Runner = { host: '', url: '', calls: [], capabilities };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      const reply = (status: number, body: Line) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.method === 'GET' && req.url === '/report') return reply(200, { weights: [], capabilities: runner.capabilities });
      if (req.method !== 'POST') return reply(404, { error: `no ${req.method} ${req.url} here` });
      const call = { path: req.url ?? '', body: parse(Buffer.concat(chunks).toString('utf8')) ?? {} };
      runner.calls.push(call);
      try { const a = answer(call); return reply(a.status, a.body); } catch (e) { return reply(500, { error: message(e) }); }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as net.AddressInfo).port;
  runner.host = `127.0.0.1:${port}`;
  runner.url = `http://127.0.0.1:${port}`;
  return runner;
}

export const b64 = (bytes: Uint8Array | string): string => Buffer.from(bytes).toString('base64');
export const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');

export function gridObj(name: string, columns: number, rows: number): string {
  const lines = [`o ${name}`];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) lines.push(`v ${c} 0 ${r}`);
  const at = (c: number, r: number) => r * (columns + 1) + c + 1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    lines.push(`f ${at(c, r)} ${at(c, r + 1)} ${at(c + 1, r + 1)}`);
    lines.push(`f ${at(c, r)} ${at(c + 1, r + 1)} ${at(c + 1, r)}`);
  }
  return `${lines.join('\n')}\n`;
}

export function objToGlb(text: string): Buffer {
  const name = /^o (.+)$/m.exec(text)?.[1] ?? 'mesh';
  const positions = [...text.matchAll(/^v (\S+) (\S+) (\S+)$/gm)].flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
  const indices = [...text.matchAll(/^f (\d+) (\d+) (\d+)$/gm)].flatMap((m) => [Number(m[1]) - 1, Number(m[2]) - 1, Number(m[3]) - 1]);
  const pos = Buffer.alloc(positions.length * 4);
  positions.forEach((v, i) => pos.writeFloatLE(v, i * 4));
  const idx = Buffer.alloc(indices.length * 4);
  indices.forEach((v, i) => idx.writeUInt32LE(v, i * 4));
  const bin = Buffer.concat([pos, idx]);
  const min = [0, 1, 2].map((k) => Math.min(...positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...positions.filter((_, i) => i % 3 === k)));
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0, mode: 4 }] }],
    materials: [{ name: `${name}-paint`, pbrMetallicRoughness: { baseColorFactor: [0.6, 0.5, 0.4, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    buffers: [{ byteLength: bin.length }],
  };
  const pad = (b: Buffer, fill: number) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);
  const jsonChunk = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binChunk = pad(bin, 0);
  const head = (length: number, type: number) => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  return Buffer.concat([header, head(jsonChunk.length, 0x4e4f534a), jsonChunk, head(binChunk.length, 0x004e4942), binChunk]);
}

export interface Reading { meshes: { name: string; triangles: number }[]; materials: number; skins: number; animations: number }
export function importGlb(bytes: Buffer): Reading {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a binary glTF file');
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString('utf8')) as Line;
  const count = (a: number | undefined): number => (typeof a === 'number' ? Number(json.accessors?.[a]?.count ?? 0) : 0);
  const meshes = ((json.meshes ?? []) as Line[]).map((m, i) => ({
    name: String(m.name ?? `mesh ${i}`),
    triangles: ((m.primitives ?? []) as Line[]).reduce((sum, p) => sum + Math.floor((typeof p.indices === 'number' ? count(p.indices) : count(p.attributes?.POSITION)) / 3), 0),
  }));
  return { meshes, materials: (json.materials ?? []).length, skins: (json.skins ?? []).length, animations: (json.animations ?? []).length };
}
