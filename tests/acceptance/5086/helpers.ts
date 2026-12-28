import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #5086.0fba8e28';
export const KIND = 'navigate';
export const NAMED = ['links.drop.fall', 'tags', 'shapes'];
export const ANCHOR = "  shapes: { type: 'boolean' },\n}, ['capsule', 'climb']);";
export const GAINED = "  shapes: { type: 'boolean' },\n  gained: { type: 'integer', minimum: 0 },\n}, ['capsule', 'climb']);";

export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
export const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh5086-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {  }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await new Promise<void>((resolve) => setTimeout(resolve, 50)); // deadline: bounds the wait for owned processes to exit before SIGKILL
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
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
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs); // deadline: turns a hung program into a failure
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

const targetDir = (): string => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
let hookBuilt: Promise<string> | undefined;
async function deepHook(): Promise<string> {
  const path = join(targetDir(), 'debug', 'deep-hook');
  if (existsSync(path)) return '';
  hookBuilt ??= runProgram(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '1440', '--', join(REPO, 'scripts/lease'), 'cargo', 'build', '--locked', '-p', 'deep-hook'], {
    cwd: REPO,
    env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0', DEEP_LEASE_WAIT: '1440' },
    timeoutMs: 1440 * 60_000,
  }).then((r) => (r.code === 0 ? '' : `BLOCKED: cargo build --locked -p deep-hook (through scripts/throttle.mjs build) exits ${String(r.code)}: ${r.stderr.slice(-2500)}; this is not a pass`));
  const error = await hookBuilt;
  if (error) return error;
  return existsSync(path) ? '' : `BLOCKED: cargo built deep-hook and ${path} isn't there; this is not a pass`;
}

async function startHub(home: string, env: Record<string, string>): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000); // deadline: turns a hub that never says ready into BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch {  }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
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
  request(method: string, params: Line, timeoutMs = 600_000): Promise<Line> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs); // deadline: turns a silent deep mcp into a failure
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-5086', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export async function navigateListed(folder: string): Promise<Line | string> {
  if (!existsSync(CLI)) return `BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`;
  const hook = await deepHook();
  if (hook) return hook;
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  let mcp: Mcp;
  try {
    await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
    mcp = await startMcp(home, project);
  } catch (e) { const why = first(message(e)); return `${why.startsWith('BLOCKED:') ? '' : 'BLOCKED: '}${why}; this is not a pass`; }
  const ran = await runProgram(NODE, [CLI, 'install', folder], { cwd: project, env: childEnv(home), timeoutMs: 1_800_000 });
  if (ran.code !== 0) return `BLOCKED: deep install ${folder} didn't load it: ${shown(ran)}; this is not a pass`;
  const reply = await mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'list' } });
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  if (reply.error || result.isError === true || !Array.isArray(value.kinds)) return `BLOCKED: deep_job {op: list} gave no kinds: ${show(reply.error ?? value)}; this is not a pass`;
  const entry = (value.kinds as Line[]).find((k) => k?.kind === KIND);
  if (!isObject(entry)) return `BLOCKED: deep_job {op: list} lists no kind ${KIND}: ${(value.kinds as Line[]).map((k) => String(k?.kind)).join(', ')}; this is not a pass`;
  return entry;
}

export async function installedSchema(folder: string): Promise<Line | string> {
  const held: Record<string, Line> = {};
  const deep = new Proxy({}, {
    get: (_t, name) => (name === 'registerJob' ? async (kind: string, job: Line) => { held[kind] = job; } : name === 'then' ? undefined : async () => undefined),
  });
  try {
    const plugin = await import(pathToFileURL(join(folder, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
    if (typeof plugin.default !== 'function') return `BLOCKED: ${folder}/index.ts has no default export; this is not a pass`;
    await plugin.default(deep);
  } catch (e) { return `BLOCKED: running ${folder}/index.ts's registration threw: ${first(message(e))}; this is not a pass`; }
  const params = held[KIND]?.schema?.params;
  return isObject(params) ? params : `BLOCKED: ${folder} registers no ${KIND} kind with a params schema; this is not a pass`;
}

export function typeAt(schema: unknown, path: string): unknown {
  let node: unknown = schema;
  for (const part of path.split('.')) node = isObject(node) && isObject(node.properties) ? node.properties[part] : undefined;
  return isObject(node) ? node.type : undefined;
}

export async function gainedCopy(): Promise<string> {
  const dir = join(tempDir(), 'asset-tools');
  cpSync(PLUGIN, dir, { recursive: true });
  const index = join(dir, 'index.ts');
  const source = readFileSync(index, 'utf8');
  if (source.split(ANCHOR).length !== 2) return `BLOCKED: ${PLUGIN}/index.ts no longer ends navigate's params with \`shapes\` the way this suite gains a field after it; this is not a pass`;
  writeFileSync(index, source.replace(ANCHOR, GAINED));
  const { packageDigest } = await import(pathToFileURL(join(REPO, 'packages/extension-host/dist/index.js')).href) as { packageDigest: (folder: string) => string };
  const manifest = join(dir, 'deepbuild.json');
  writeFileSync(manifest, `${JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')), digest: packageDigest(dir) }, null, 2)}\n`);
  return dir;
}
