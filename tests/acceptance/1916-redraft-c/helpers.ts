import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore, type License } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/digest.ts';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
export const TIMEOUT = 3_600_000;
export const AC2 = 'AC2 #1916.6c477da2';
export const PLUGIN = 'deepbuild/asset-tools';
export const CONVERT_TOOL = 'stl-in@1.0.0';
export const IMPORT_TOOL = 'glb-import@1.0.0';
export const IMPORT_DROPS_ONE = 'glb-import-drops-one@1.0.0';

export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1916c-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

export function deepShowBuild(): string {
  const features = process.env.PLANT_1916C === 'asset-import-in-canvas' ? ['--features', 'test-asset-import-in-canvas'] : [];
  const args = ['cargo', 'build', '--locked', '--bin', 'deep-show', ...features];
  const built = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env: { ...process.env, CARGO_TARGET_DIR: TARGET }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(built.status, `scripts/lease ${args.join(' ')} builds deep-show: ${(built.stderr ?? '').slice(-3000)}`).toBe(0);
  const bin = join(tempDir(), 'deep-show');
  copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  return bin;
}

export function deepShowRun(bin: string, scenario: Line): Line[] {
  const ran = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  expect(ran.status, `deep-show run exits 0; stderr: ${(ran.stderr ?? '').slice(0, 2000)}`).toBe(0);
  const out = parse(ran.stdout.split('\n').find((l) => l !== '') ?? '');
  expect(out?.ok, `deep-show run takes the scenario: ${show(out)}`).toBe(true);
  return out!.replies as Line[];
}

export const evidenceDir = (): string => tempDir();

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|PLANT_)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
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
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${e.message}` }); });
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

export interface World { mcp: Mcp; sources: Record<string, string> }
export interface Source { name: string; bytes: Uint8Array; license: License }

async function seedYourFiles(home: string, files: Source[]): Promise<Record<string, string>> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const you = store.connect({ role: 'you', via: 'drop' });
  const shas: Record<string, string> = {};
  for (const f of files) {
    const put = await you.put({ bytes: f.bytes, kind: 'file', source: f.name, redaction: 'unknown', license: f.license });
    expect(put.status, `the evidence store keeps your file ${f.name}: ${show(put)}`).toBe('stored');
    if (put.status === 'stored') shas[f.name] = put.evidence.sha256;
  }
  return shas;
}

async function startRunner(): Promise<string> {
  const child = spawn(NODE, [join(HERE, 'runner.mjs')], { cwd: HERE, env: { PATH: process.env.PATH ?? '/usr/bin:/bin' }, stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.add(child.pid);
  child.stderr!.resume();
  const line = await firstLine(child, 60_000);
  const url = /^listening (http:\/\/127\.0\.0\.1:\d+)$/.exec(line ?? '')?.[1];
  expect(url, `the stand-in runner listens on 127.0.0.1: ${show(line)}`).toBeDefined();
  return url!;
}

function writeRunnerPlugin(dir: string, url: string): void {
  const host = new URL(url).host;
  const tools = [
    { kind: 'convert', tool: CONVERT_TOOL, params: { type: 'object', properties: { from: { enum: ['stl'] } }, required: ['from'], additionalProperties: true }, outputs: ['mesh', 'receipt'] },
    { kind: 'import.headless', tool: IMPORT_TOOL, params: { type: 'object', additionalProperties: true }, outputs: ['report', 'log'] },
    { kind: 'import.headless', tool: IMPORT_DROPS_ONE, params: { type: 'object', additionalProperties: true }, outputs: ['report', 'log'] },
  ];
  mkdirSync(dir, { recursive: true });
  const registrations = tools.map((t) => `  await deep.registerJobTool(${JSON.stringify(t.kind)}, ${JSON.stringify({ tool: t.tool, params: t.params, run: { url: `${url}/${t.tool}` }, outputs: t.outputs, qualification: {} })});`);
  writeFileSync(join(dir, 'index.ts'), `export default async function (deep: any): Promise<void> {\n${registrations.join('\n')}\n}\n`);
  const manifest = {
    id: 'acceptance/runner-1916c', version: '1.0.0',
    job_tools: tools.map((t) => ({ kind: t.kind, tool: t.tool, host })),
    requires: { preview: ['deep.registerJobTool'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
}

export async function openWorld(files: Source[]): Promise<World> {
  expect(existsSync(CLI), `${CLI} is built (npm run build --workspaces)`).toBe(true);
  expect(existsSync(join(TARGET, 'debug', 'deep-hook')), `deep-hook is built in ${TARGET} (cargo build --locked -p deep-hook -p deep-evidence)`).toBe(true);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const sources = await seedYourFiles(home, files);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const hub = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (hub.pid) owned.add(hub.pid);
  let hubErr = '';
  hub.stderr!.setEncoding('utf8').on('data', (d: string) => (hubErr = (hubErr + d).slice(-8000)));
  const ready = await firstLine(hub, 300_000);
  expect(parse(ready ?? '')?.ready, `the hub starts (deep hub run): ${show(ready)} ${hubErr.slice(-1500)}`).toBe(true);
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1916-redraft-c', version: '0' } }, 300_000);
  expect(init.result, `deep mcp takes initialize: ${show(init)}`).toBeDefined();
  mcp.notify('notifications/initialized');
  const env = childEnv(home);
  const assetTools = await runProgram([CLI, 'install', ASSET_TOOLS], project, env);
  expect(assetTools.code, `deep install packages/jobs/asset-tools: ${shown(assetTools)}`).toBe(0);
  const url = await startRunner();
  const pluginDir = join(tmp, 'runner-plugin');
  writeRunnerPlugin(pluginDir, url);
  const installed = await runProgram([CLI, 'install', pluginDir], project, env);
  expect(installed.code, `deep install of the runner's plug-in, whose ${CONVERT_TOOL} passes convert's STL fixture: ${shown(installed)}`).toBe(0);
  return { mcp, sources };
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
