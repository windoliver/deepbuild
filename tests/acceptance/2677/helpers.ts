import { spawn, spawnSync, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

export const ID = {
  start: '#2677.03b2bfc7',
  sessions: '#2677.e639eba5',
  waiter: '#2677.1f2fb669',
  feeds: '#2677.e408f3bf',
} as const;

export interface Counted { pid: number; footprintBytes: number | null; peakFootprintBytes: number | null }
export interface Reading { processes: Counted[]; total: { footprintBytes: number | null } }
export const reader = (await import(pathToFileURL(join(REPO, 'benchmarks/process-reader.mjs')).href)) as { readSinceStart(pid: number): Reading };

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
export const mb = (bytes: number | null | undefined): string => (bytes === null || bytes === undefined ? 'no reading' : `${(bytes / 1e6).toFixed(2)} MB`);

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let ulidCount = 0;
export function ulidAt(ms: number): string {
  let time = '';
  for (let rest = ms, i = 0; i < 10; i++, rest = Math.floor(rest / 32)) time = CROCKFORD.charAt(rest % 32) + time;
  let tail = '';
  for (let rest = ++ulidCount, i = 0; i < 16; i++, rest = Math.floor(rest / 32)) tail = CROCKFORD.charAt(rest % 32) + tail;
  return time + tail;
}

export function ownPeak(reading: Reading, pid: number): number | null {
  return reading.processes.find((process) => process.pid === pid)?.peakFootprintBytes ?? null;
}

const folders: string[] = [];
const children: ChildProcess[] = [];
const loosePids = new Set<number>();

export function tempFolder(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh2677-'));
  folders.push(dir);
  return dir;
}

export function owned<T extends ChildProcess>(child: T): T {
  children.push(child);
  return child;
}

export function holdPid(pid: number): void {
  loosePids.add(pid);
}

export const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};

export async function endChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((done) => child.once('exit', () => done()));
  child.stdin?.end();
  await Promise.race([exited, sleep(2 * SECOND)]);
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  const late = setTimeout(() => child.kill('SIGKILL'), 20 * SECOND);
  await exited;
  clearTimeout(late);
}

export async function endPid(pid: number): Promise<void> {
  if (!alive(pid)) return;
  try { process.kill(pid, 'SIGTERM'); } catch { return; }
  for (let waited = 0; alive(pid) && waited < 30 * SECOND; waited += 200) await sleep(200);
  if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { return; }
}

afterAll(async () => {
  for (const child of children.splice(0).reverse()) await endChild(child);
  for (const pid of [...loosePids]) { await endPid(pid); loosePids.delete(pid); }
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}, 3 * MINUTE);

export function within<T>(promise: Promise<T>, what: string, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(`BLOCKED: ${what}: nothing within ${ms / SECOND} s`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export function cleanEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|TMUX)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), DEEP_HUB_TEST_CONFIRM: join(home, 'confirm'), LC_ALL: 'C' };
}

export function needBuilt(): void {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is not built; run npm ci and npm run build --workspaces first`);
  for (const program of ['deep-hook', 'deep-evidence']) {
    if (!['release', 'debug'].some((profile) => existsSync(join(REPO, 'target', profile, program)))) throw Error(`BLOCKED: no ${program} is built under ${join(REPO, 'target')}; run cargo build --release --locked -p ${program} first`);
  }
}

const said = (command: string, ...args: string[]): string => {
  const ran = spawnSync(command, args, { encoding: 'utf8' });
  return ran.status === 0 ? ran.stdout.trim() : '';
};

export function machine(): string {
  return `${said('sysctl', '-n', 'hw.model') || process.platform}, macOS ${said('sw_vers', '-productVersion') || '?'} (${said('sw_vers', '-buildVersion') || '?'}), Node ${process.version}, one-minute load ${said('sysctl', '-n', 'vm.loadavg').split(/\s+/)[1] ?? '?'}`;
}

export function unfitForBudgets(): string | null {
  if (process.platform !== 'darwin') return `this machine runs ${process.platform}, and the reference Macs run macOS`;
  const macs = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];
  const model = said('sysctl', '-n', 'hw.model');
  if (!macs.includes(model)) return `${model || 'this machine'} is not a reference Mac (${macs.join(', ')})`;
  if (!/'AC Power'/.test(said('pmset', '-g', 'batt'))) return 'the machine is not on mains power';
  if (/^\s*lowpowermode\s+1\s*$/m.test(said('pmset', '-g'))) return 'Low Power Mode is on';
  if ([...said('pmset', '-g', 'therm').matchAll(/_Limit\s*=\s*(\d+)/g)].some((limit) => Number(limit[1]) < 100)) return 'the thermal state is not nominal';
  return null;
}

export async function hubForHome(home: string, cwd: string, env: NodeJS.ProcessEnv): Promise<ChildProcessWithoutNullStreams> {
  needBuilt();
  const hub = owned(spawn(NODE, ['--expose-gc', CLI, 'hub', 'run'], { cwd, env: { ...env, HOME: home }, stdio: ['pipe', 'pipe', 'pipe'] }));
  let errors = '';
  hub.stderr.setEncoding('utf8').on('data', (d: string) => (errors = (errors + d).slice(-4000)));
  await within(new Promise<void>((done, fail) => {
    createInterface({ input: hub.stdout }).on('line', (text) => {
      try { if ((JSON.parse(text) as { ready?: boolean }).ready === true) done(); } catch { return; }
    });
    hub.once('exit', (code) => fail(Error(`BLOCKED: the hub exited ${code} before its ready line: ${errors}`)));
  }), 'the hub', 5 * MINUTE);
  return hub;
}

export interface Mcp {
  child: ChildProcessWithoutNullStreams;
  pid: number;
  tools: number;
  ask(method: string, params?: object, ms?: number): Promise<{ result?: { tools?: unknown[] }; error?: unknown }>;
  said(): string;
}

export async function openMcp(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<Mcp> {
  const child = owned(spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] }));
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => (errors = (errors + d).slice(-2000)));
  child.stdin.on('error', () => undefined);
  const waiting = new Map<number, (reply: { result?: { tools?: unknown[] }; error?: unknown }) => void>();
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (text) => {
    if (text.length > 1_000_000) return;
    let reply: { id?: number; result?: { tools?: unknown[] }; error?: unknown };
    try { reply = JSON.parse(text) as typeof reply; } catch { return; }
    if (typeof reply.id === 'number') { waiting.get(reply.id)?.(reply); waiting.delete(reply.id); }
  });
  let next = 0;
  const line = [command, ...args].join(' ');
  const ask = (method: string, params?: object, ms = MINUTE) => {
    const id = ++next;
    return within(new Promise<{ result?: { tools?: unknown[] }; error?: unknown }>((done) => {
      waiting.set(id, done);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })}\n`);
    }), `${line}: ${method}; it said ${errors}`, ms);
  };
  const init = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: ${line} refused initialize: ${JSON.stringify(init)}`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const listed = await ask('tools/list');
  const tools = Array.isArray(listed.result?.tools) ? listed.result!.tools!.length : 0;
  return { child, pid: child.pid!, tools, ask, said: () => errors };
}

export function emptyNode(cwd: string, env: NodeJS.ProcessEnv): ChildProcess {
  return owned(spawn(NODE, ['-e', 'setTimeout(() => {}, 2 ** 30)'], { cwd, env, stdio: 'ignore' }));
}
