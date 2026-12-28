import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openEvidenceStore, type License } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1989a-'));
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
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {  }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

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
function runProgram(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), 1_800_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

async function startHub(home: string, env: Record<string, string>): Promise<void> {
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
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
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

export interface Seed { name: string; bytes: Buffer; license: License }
export interface World { tmp: string; home: string; mcp: Mcp; evidence: string; sha: Record<string, string> }

export async function openWorld(seeds: Seed[]): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`scripts/lease npm run build --workspaces\` first; this is not a pass`);
  for (const bin of ['deep-hook', 'deep-evidence']) if (!existsSync(join(REPO, 'target', 'debug', bin))) throw Error(`BLOCKED: target/debug/${bin} is missing; build it with \`scripts/lease cargo build --locked -p deep-hook -p deep-evidence\` first; this is not a pass`);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(project);
  const evidence = join(home, '.deepbuild', 'evidence');
  const writer = (await openEvidenceStore({ root: evidence })).connect({ role: 'you', via: 'drop' });
  const sha: Record<string, string> = {};
  for (const s of seeds) {
    const put = await writer.put({ bytes: s.bytes, kind: 'file', source: s.name, redaction: 'unknown', license: s.license });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your file ${s.name}: ${put.reason}`);
    sha[s.name] = put.evidence.sha256;
  }
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1989a', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const ran = await runProgram([CLI, 'install', ASSET_TOOLS], project, childEnv(home));
  if (ran.code !== 0) throw Error(`BLOCKED: deep install of asset-tools didn't load it: ${shown(ran)}`);
  return { tmp, home, mcp, evidence, sha };
}

export interface Plant { host: string; url: string; calls: { params: Line; mesh?: Buffer }[] }
export async function startPlant(answer: (body: Line) => Line): Promise<Plant> {
  const calls: Plant['calls'] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities: [] })); return; }
      if (req.method !== 'POST') { res.statusCode = 404; res.end('{}'); return; }
      const body = parse(Buffer.concat(chunks).toString('utf8')) ?? {};
      try {
        const out = answer(body);
        calls.push({ params: body.params ?? {}, mesh: Buffer.from(String(out.outputs.mesh), 'base64') });
        res.end(JSON.stringify(out));
      } catch (e) {
        calls.push({ params: body.params ?? {} });
        res.statusCode = 500;
        res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
      }
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as net.AddressInfo).port;
  return { host: `127.0.0.1:${port}`, url: `http://127.0.0.1:${port}/bake`, calls };
}

const PLUGIN_INDEX = [
  "import { readFileSync } from 'node:fs';",
  '',
  "const tool = JSON.parse(readFileSync(new URL('./tool.json', import.meta.url), 'utf8'));",
  '',
  'export default async function (deep: any): Promise<void> {',
  "  await deep.registerJobTool('convert', tool);",
  '}',
  '',
].join('\n');

export function installConvertTool(w: World, plant: Plant, tool: string, params: Line): Promise<Ran> {
  const dir = join(w.tmp, 'plugin-planted-baker');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), PLUGIN_INDEX);
  writeFileSync(join(dir, 'tool.json'), `${JSON.stringify({ tool, params, run: { url: plant.url }, needs: [], outputs: ['mesh', 'receipt'], qualification: {} }, null, 2)}\n`);
  const manifest: Line = { id: 'test/planted-baker', version: '1.0.0', digest: `d1:${'0'.repeat(64)}`, requires: { preview: ['deep.registerJobTool'] }, job_tools: [{ kind: 'convert', tool, host: plant.host }] };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return runProgram([CLI, 'install', dir], w.tmp, childEnv(w.home));
}

export interface JobRun { value: Line; text: string; status: string }
export async function convert(w: World, tool: string, params: Line, inputs: { name: string; file: string }[]): Promise<JobRun> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'run', kind: 'convert', tool, params: JSON.stringify(params), inputs: inputs.map((i) => ({ name: i.name, sha256: w.sha[i.file] })) } });
  if (reply.error) return { value: reply.error as Line, text: JSON.stringify(reply.error), status: 'error' };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { value, text: text || JSON.stringify(value), status: String(value.status ?? (result.isError === true ? 'error' : '')) };
}
export const brief = (r: JobRun): string => `status ${r.status}; reply ${r.text.slice(0, 2000)}`;
export const storedPath = (w: World, sha: string): string => join(w.evidence, sha.slice(0, 2), sha.slice(2));

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
async function khronosValidator(): Promise<{ validateBytes: (b: Uint8Array, o?: Line) => Promise<Line> }> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  if (!existsSync(join(dir, 'package', 'package.json'))) {
    const url = `https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`;
    const got = Buffer.from(await (await fetch(url)).arrayBuffer());
    const integrity = `sha512-${createHash('sha512').update(got).digest('base64')}`;
    if (integrity !== VALIDATOR.integrity) throw Error(`BLOCKED: the Khronos glTF Validator ${VALIDATOR.version} fetched from ${url} hashes to ${integrity}, not the pinned ${VALIDATOR.integrity}`);
    const staging = `${dir}.${process.pid}`;
    mkdirSync(staging, { recursive: true });
    writeFileSync(join(staging, 'validator.tgz'), got);
    const tar = spawnSync('tar', ['-xzf', 'validator.tgz'], { cwd: staging, encoding: 'utf8' });
    if (tar.status !== 0) throw Error(`BLOCKED: the validator's tarball didn't unpack: ${tar.stderr}`);
    renameSync(staging, dir);
  }
  return createRequire(join(dir, 'package', 'package.json'))('./') as { validateBytes: (b: Uint8Array, o?: Line) => Promise<Line> };
}

export async function validatorErrors(glb: Buffer): Promise<Line[]> {
  const report = await (await khronosValidator()).validateBytes(new Uint8Array(glb), { uri: 'baked.glb', externalResourceFunction: (uri: string) => Promise.reject(Error(`the .glb names the outside file ${uri}`)) });
  return (Array.isArray(report.issues?.messages) ? report.issues.messages as Line[] : []).filter((m) => m.severity === 0);
}
