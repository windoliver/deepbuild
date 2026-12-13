import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const ENGINE = join(REPO, 'packages', 'jobs', 'engine');
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #454.12d715ec', 2: 'AC2 #454.0d928a98', 3: 'AC3 #454.34933367', 4: 'AC4 #454.7a6842b9', 5: 'AC5 #454.feed9023', 6: 'AC6 #454.72e20380',
} as const;
export const TOOL = { simplify: 'meshoptimizer@1.3.0', compress: 'gltfpack@1.3.0', boolean: 'manifold-boolean@3.5.5' } as const;
export const BOOLEAN_DEFAULTS = { solver: 'manifold', weld: 0.00001, parts: 'keep' };
export const DEFECTS = ['non_manifold_edges', 'non_manifold_vertices', 'inconsistent_edges', 'flipped_faces', 'degenerate_faces', 'boundary_edges'] as const;

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh454-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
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

async function startHub(home: string, env: Record<string, string>): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const line = await firstLine(child, 300_000);
  if (parse(line ?? '')?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${String(line).slice(0, 500)} ${err.slice(-1500)}; this is not a pass`);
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

export interface World { tmp: string; home: string; project: string; mcp: Mcp; evidence: string; plants: Map<string, string> }
export interface YourFile { name: string; bytes: Uint8Array }

async function seedYourFiles(home: string, files: YourFile[]): Promise<void> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const writer = store.connect({ role: 'you', via: 'drop' });
  for (const f of files) {
    const put = await writer.put({ bytes: f.bytes, kind: 'file', source: f.name, redaction: 'unknown', license: { name: 'CC0-1.0', allows: ['export', 'report'] } });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your file ${f.name}: ${put.reason}; this is not a pass`);
  }
}

export interface WorldOptions { plugins: string[]; hubPlant?: string; yours?: YourFile[] }
async function openWorld(o: WorldOptions): Promise<World> {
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
  if (o.yours?.length) await seedYourFiles(home, o.yours);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), ...(o.hubPlant ? { DEEP_454_PLANT: o.hubPlant } : {}) });
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-454', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}; this is not a pass`);
  mcp.notify('notifications/initialized');
  const w: World = { tmp, home, project, mcp, evidence: join(home, '.deepbuild', 'evidence'), plants: new Map() };
  for (const folder of o.plugins) {
    const ran = await install(w, folder);
    if (ran.code !== 0) throw Error(`BLOCKED: deep install ${folder.replace(REPO, '')} didn't load it: ${shown(ran)}; this is not a pass`);
  }
  return w;
}
const worlds = new Map<string, Promise<World>>();
export function worldOf(name: string, o: WorldOptions): Promise<World> {
  let p = worlds.get(name);
  if (!p) { p = openWorld(o); worlds.set(name, p); }
  return p;
}

const install = (w: World, folder: string): Promise<Ran> => runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });

export interface Outcome { isError: boolean; value: Line; text: string }
async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export async function toolsOf(w: World, kind: string): Promise<string[]> {
  const o = await deepJob(w, { op: 'list' });
  if (o.isError || !Array.isArray(o.value.kinds)) return expect.fail(`deep_job {op: list} gave no kinds: ${o.text.slice(0, 1500)}`);
  return (((o.value.kinds as Line[]).find((k) => k.kind === kind)?.tools as Line[] | undefined) ?? []).map((t) => String(t.tool));
}

export interface Input { name: string; bytes: Buffer; byHash?: boolean }
export function runJob(w: World, kind: string, tool: string, params: Line, inputs: Input[]): Promise<Outcome> {
  return deepJob(w, {
    op: 'run', kind, tool, params: JSON.stringify(params),
    inputs: inputs.map((i) => {
      if (i.byHash) return { name: i.name, sha256: sha256(i.bytes) };
      const path = join(w.tmp, `${sha256(i.bytes)}.glb`);
      writeFileSync(path, i.bytes);
      return { name: i.name, sha256: null, path };
    }),
  });
}

export const statusOf = (o: Outcome): string => String(o.value.status ?? (o.isError ? 'error' : ''));
export const reasonOf = (o: Outcome): string => String(o.value.reason ?? '');
export const receiptOf = (o: Outcome): Line => (isObject(o.value.receipt) ? (o.value.receipt as Line) : {});
export const brief = (o: Outcome): string => `reply ${o.text.slice(0, 2000)}`;

export function stored(w: World, sha: string): Buffer | null {
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return /^[0-9a-f]{64}$/.test(sha) && existsSync(path) ? readFileSync(path) : null;
}
export function storedHashes(w: World): string[] {
  const found: string[] = [];
  for (const prefix of existsSync(w.evidence) ? readdirSync(w.evidence) : []) {
    if (!/^[0-9a-f]{2}$/.test(prefix)) continue;
    for (const rest of readdirSync(join(w.evidence, prefix))) if (/^[0-9a-f]{62}$/.test(rest)) found.push(`${prefix}${rest}`);
  }
  return found.sort();
}
export function outputFile(w: World, o: Outcome, name: string): Buffer {
  const sha = isObject(o.value.outputs) && isObject(o.value.outputs[name]) ? String(o.value.outputs[name].sha256 ?? '') : '';
  const bytes = stored(w, sha);
  if (!bytes) return expect.fail(`the done reply's output ${name} (${sha || 'no sha256'}) isn't in the evidence store: ${o.text.slice(0, 1200)}`);
  return bytes;
}

export function doneWith(o: Outcome, what: string): void {
  expect(statusOf(o), `${what} is done: ${brief(o)}`).toBe('done');
}
export function failedWith(o: Outcome, what: string): void {
  expect(statusOf(o), `${what} fails: ${brief(o)}`).toBe('failed');
}

export type Counts = Record<(typeof DEFECTS)[number], number>;
export function shadingCounts(o: Outcome, side: 'input' | 'output', what: string): Counts {
  const receipt = receiptOf(o);
  const counts = {} as Counts;
  for (const d of DEFECTS) {
    const v = receipt[`shading.${side}.${d}`];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return expect.fail(`${what}: the receipt's shading.${side}.${d} is ${show(v ?? null, 100)}, not a count (README: Surface choices); receipt ${show(receipt, 1500)}`);
    counts[d] = v;
  }
  return counts;
}
export const outputMeasured = (o: Outcome): string[] => Object.keys(receiptOf(o)).filter((k) => k.startsWith('shading.output.'));

export function addedDefects(o: Outcome, what: string): string[] {
  const input = shadingCounts(o, 'input', what);
  const output = shadingCounts(o, 'output', what);
  return DEFECTS.filter((d) => output[d] > input[d]).map((d) => `${d} ${input[d]} → ${output[d]}`);
}

export const namesCount = (reason: string, defect: string, count: number): boolean =>
  new RegExp(`\\b${defect}\\b[^;]*?(?<![\\d:./])${count}(?![\\d:./])`).test(reason);
export const namesOp = (reason: string, index: number, op: string): boolean => reason.includes(`ops[${index}]`) && new RegExp(`\\b${op}\\b`).test(reason);
export function pointsIn(reason: string): number[][] {
  const n = '(-?\\d+(?:\\.\\d+)?(?:e-?\\d+)?)';
  return [...reason.matchAll(new RegExp(`\\(\\s*${n}\\s*,\\s*${n}\\s*,\\s*${n}\\s*\\)`, 'g'))].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
}

async function rightDescriptor(folder: string, kind: string, tool: string): Promise<Line> {
  const tools: { kind: string; descriptor: Line }[] = [];
  const api = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (k: unknown, descriptor: unknown) => { tools.push({ kind: String(k), descriptor: JSON.parse(JSON.stringify(descriptor ?? {})) as Line }); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(folder, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
  if (typeof plugin.default !== 'function') return expect.fail(`${folder}/index.ts has no default export`);
  await plugin.default(api);
  const right = tools.find((t) => t.kind === kind && t.descriptor.tool === tool);
  if (!right) return expect.fail(`${folder.replace(REPO, '')} registers no ${tool} for ${kind}`);
  const runs = right.descriptor.run as Line | undefined;
  if (typeof runs?.dir !== 'string' || typeof runs.entry !== 'string') return expect.fail(`${tool} doesn't run as its own files (run {dir, entry}): ${show(runs)}`);
  return right.descriptor;
}

export type Mode = 'flip-face' | 'index-past' | 'fin' | 'open-rim' | 'base-unchanged' | 'one-cut-out' | 'quantize-cm';
export async function plant(w: World, kind: keyof typeof TOOL, mode: Mode, on: Buffer[]): Promise<string> {
  const source = kind === 'boolean' ? ASSET_TOOLS : ENGINE;
  const right = await rightDescriptor(source, kind, TOOL[kind]);
  const runs = right.run as Line;
  const tool = `${mode}@1.0.0`;
  const dir = join(w.tmp, `planted-${mode}`);
  const folder = join(dir, String(runs.dir));
  mkdirSync(dir, { recursive: true });
  cpSync(join(source, String(runs.dir)), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-454-tool.mjs'), readFileSync(join(HERE, 'plant', 'tool.mjs.fixture')));
  writeFileSync(join(folder, 'deep-454-plan.json'), `${JSON.stringify({ entry: runs.entry, mode, on: on.map(sha256) })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind, descriptor: { ...right, tool, run: { ...runs, entry: 'deep-454-tool.mjs' } } }, null, 2)}\n`);
  const manifest = { id: `test/${mode}`, version: '1.0.0', job_tools: [{ kind, tool }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: 'd1:0' }, null, 2)}\n`);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  const ran = await install(w, dir);
  expect(ran.code, `deep install of the planted ${tool} loads it, so it reaches the job's checks: ${shown(ran)}`).toBe(0);
  expect(await toolsOf(w, kind), `deep_job lists the planted ${tool} for ${kind}`).toContain(tool);
  w.plants.set(tool, folder);
  return tool;
}

export function plantWrites(w: World, tool: string, params: Line, inputs: Record<string, Buffer | Buffer[]>): Record<string, Buffer> {
  const folder = w.plants.get(tool)!;
  const encoded = Object.fromEntries(Object.entries(inputs).map(([n, b]) => [n, Array.isArray(b) ? b.map((x) => x.toString('base64')) : b.toString('base64')]));
  const ran = spawnSync(NODE, [join(folder, 'deep-454-tool.mjs')], { cwd: folder, input: JSON.stringify({ params, inputs: encoded }), env: { PATH: '/usr/bin:/bin', HOME: folder, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` }, maxBuffer: 1 << 30 });
  const answer = parse(String(ran.stdout ?? ''));
  if (ran.status !== 0 || !isObject(answer?.outputs)) return expect.fail(`${tool} run on its own wrote no outputs: exit ${ran.status}, ${String(ran.stdout).slice(0, 600)}, stderr ${String(ran.stderr).slice(-600)}`);
  return Object.fromEntries(Object.entries(answer.outputs as Line).map(([n, b]) => [n, Buffer.from(String(b), 'base64')]));
}

const PRIVATE_RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export async function exactBooleanTool(w: World): Promise<string> {
  const where = PRIVATE_RUNNER.replace(homedir(), '~');
  if (!existsSync(join(PRIVATE_RUNNER, 'serve.mjs')) || !existsSync(join(PRIVATE_RUNNER, 'plugin.mjs'))) {
    throw Error(`BLOCKED: no private runner at ${where} (serve.mjs and plugin.mjs), so solver: exact has no tool here; this is not a pass`);
  }
  const env = withoutGit();
  delete env.PORT;
  const child = spawn(NODE, [join(PRIVATE_RUNNER, 'serve.mjs')], { cwd: PRIVATE_RUNNER, env, stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.add(child.pid);
  const line = await firstLine(child, 120_000);
  const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\/?$/.exec(line?.trim() ?? '')?.[1];
  if (!url) throw Error(`BLOCKED: the private runner at ${where} didn't print "listening <url>": ${String(line)}; this is not a pass`);
  const dir = join(w.tmp, 'private-runner-plugin');
  const wrote = await runProgram(NODE, [join(PRIVATE_RUNNER, 'plugin.mjs'), url, dir], { cwd: PRIVATE_RUNNER, env: withoutGit(), timeoutMs: 120_000 });
  if (wrote.code !== 0) throw Error(`BLOCKED: the private runner's plugin.mjs didn't write its plug-in: ${shown(wrote)}; this is not a pass`);
  const manifest = parse(readFileSync(join(dir, 'deepbuild.json'), 'utf8')) ?? {};
  const booleans = (Array.isArray(manifest.job_tools) ? (manifest.job_tools as Line[]) : []).filter((t) => t.kind === 'boolean').map((t) => String(t.tool));
  if (booleans.length !== 1) throw Error(`BLOCKED: the private runner at ${where} joins ${booleans.length ? booleans.join(', ') : 'no tool'} to boolean, where solver: exact needs one (README: Surface choices); this is not a pass`);
  const ran = await install(w, dir);
  if (ran.code !== 0) throw Error(`BLOCKED: deep install of the private runner's plug-in failed: ${shown(ran)}; this is not a pass`);
  return booleans[0]!;
}

const PROOF_DIR = join(tmpdir(), 'deep-454-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
