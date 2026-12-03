import { spawn, spawnSync, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect, test, type TestContext } from 'vitest';

const ID = '#3504.584fff0b';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const LIMIT = 5_000_000;
const READINGS = 3;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const ENTRIES = ['deepbuild', 'deep-actions'] as const;

interface Counted { processes: { pid: number; footprintBytes: number | null }[]; total: { footprintBytes: number | null } }
const reader = (await import(pathToFileURL(join(REPO, 'benchmarks/process-reader.mjs')).href)) as { readSinceStart(pid: number): Counted };

const made: string[] = [];
const started: ChildProcess[] = [];

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((done) => child.once('exit', () => done()));
  child.kill('SIGTERM');
  const late = setTimeout(() => child.kill('SIGKILL'), 20 * SECOND); // deadline: a child that ignores SIGTERM for 20 s is ended by its PID
  await exited;
  clearTimeout(late);
}

afterAll(async () => {
  for (const child of started.splice(0).reverse()) await stop(child);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}, 2 * MINUTE); // deadline: stopping what this file started and removing its folders

function within<T>(promise: Promise<T>, what: string, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(`BLOCKED: ${what}: nothing within ${ms / SECOND} s`)), ms); }); // deadline: bounds one step of the setup, never a reading
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

function envFor(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), DEEP_HUB_TEST_CONFIRM: join(home, 'confirm'), LC_ALL: 'C' };
}

const said = (command: string, ...args: string[]): string => {
  const ran = spawnSync(command, args, { encoding: 'utf8' });
  return ran.status === 0 ? ran.stdout.trim() : '';
};

function unfit(): string | null {
  if (process.platform !== 'darwin') return `this machine runs ${process.platform}, and the reference Macs run macOS`;
  const macs = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];
  const model = said('sysctl', '-n', 'hw.model');
  if (!macs.includes(model)) return `${model || 'this machine'} is not a reference Mac (${macs.join(', ')})`;
  if (!/'AC Power'/.test(said('pmset', '-g', 'batt'))) return 'the machine is not on mains power';
  if (/^\s*lowpowermode\s+1\s*$/m.test(said('pmset', '-g'))) return 'Low Power Mode is on';
  if ([...said('pmset', '-g', 'therm').matchAll(/_Limit\s*=\s*(\d+)/g)].some((limit) => Number(limit[1]) < 100)) return 'the thermal state is not nominal';
  return null;
}

interface Entry { command: string; args: string[] }
interface World { work: string; env: NodeJS.ProcessEnv; servers: Record<(typeof ENTRIES)[number], Entry> }

async function world(): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is not built; run npm ci and npm run build --workspaces first`);
  const dir = realpathSync(mkdtempSync('/tmp/dh3504-'));
  made.push(dir);
  const home = join(dir, 'h');
  const work = join(home, 'work');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(work, { recursive: true });
  writeFileSync(join(home, 'confirm'), 'confirmed');
  const env = envFor(home);
  const hub = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  started.push(hub);
  let hubSaid = '';
  hub.stderr.setEncoding('utf8').on('data', (d: string) => (hubSaid = (hubSaid + d).slice(-4000)));
  await within(new Promise<void>((done, fail) => {
    hub.stdout.once('data', () => done());
    hub.once('exit', (code) => fail(Error(`BLOCKED: the hub exited ${code} before it was ready: ${hubSaid}`)));
  }), 'the hub', 2 * MINUTE);
  hub.stdout.resume();
  const setup = spawn(process.execPath, [CLI, 'setup'], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  started.push(setup);
  let setupSaid = '';
  setup.stdout.setEncoding('utf8').on('data', (d: string) => (setupSaid = (setupSaid + d).slice(-4000)));
  setup.stderr.setEncoding('utf8').on('data', (d: string) => (setupSaid = (setupSaid + d).slice(-4000)));
  const code = await within(new Promise<number | null>((done) => setup.once('close', (c) => done(c))), 'deep setup', 8 * MINUTE);
  if (code !== 0) throw Error(`BLOCKED: deep setup exited ${code}: ${setupSaid}`);
  const written = JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8')) as { mcpServers?: Record<string, Entry> };
  const servers = written.mcpServers ?? {};
  const missing = ENTRIES.filter((name) => typeof servers[name]?.command !== 'string');
  if (missing.length) throw Error(`BLOCKED: deep setup wrote no ${missing.join(' or ')} server in ~/.claude.json: ${JSON.stringify(servers)}`);
  return { work, env, servers: { deepbuild: servers.deepbuild!, 'deep-actions': servers['deep-actions']! } };
}

interface Row { name: string; line: string; pid: number; bytes: number | null; tools: number }

async function opened(w: World, name: (typeof ENTRIES)[number]): Promise<{ child: ChildProcessWithoutNullStreams; row: Row }> {
  const { command, args } = w.servers[name];
  const child = spawn(command, args ?? [], { cwd: w.work, env: w.env, stdio: ['pipe', 'pipe', 'pipe'] });
  started.push(child);
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => (errors = (errors + d).slice(-2000)));
  const waiting = new Map<number, (reply: { result?: { tools?: unknown[] } }) => void>();
  createInterface({ input: child.stdout }).on('line', (text) => {
    let reply: { id?: number; result?: { tools?: unknown[] } };
    try { reply = JSON.parse(text) as { id?: number; result?: { tools?: unknown[] } }; } catch { return; }
    if (typeof reply.id === 'number') { waiting.get(reply.id)?.(reply); waiting.delete(reply.id); }
  });
  const ask = (id: number, method: string, params?: object) => within(new Promise<{ result?: { tools?: unknown[] } }>((done) => {
    waiting.set(id, done);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })}\n`);
  }), `${name} (${[command, ...(args ?? [])].join(' ')}): ${method}; it said ${errors}`, MINUTE);
  const init = await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: ${name} refused initialize: ${JSON.stringify(init)}`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const listed = await ask(2, 'tools/list');
  const tools = Array.isArray(listed.result?.tools) ? listed.result!.tools!.length : 0;
  return { child, row: { name, line: [command, ...(args ?? [])].join(' '), pid: child.pid!, bytes: null, tools } };
}

const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(2)} MB`;

async function pair(w: World): Promise<{ rows: Row[]; total: number | null }> {
  const open = [await opened(w, 'deepbuild'), await opened(w, 'deep-actions')];
  const rows = open.map(({ row }) => ({ ...row, bytes: reader.readSinceStart(row.pid).total.footprintBytes }));
  for (const { child } of open) { child.stdin.end(); await stop(child); }
  return { rows, total: rows.every((row) => row.bytes !== null) ? rows.reduce((sum, row) => sum + row.bytes!, 0) : null };
}

const shown = (r: { rows: Row[]; total: number | null }): string => `${r.total === null ? 'no total' : mb(r.total)} together: ${r.rows.map((row) => `${row.name} (${row.line}, pid ${row.pid}, ${row.tools} tools listed) ${row.bytes === null ? 'no reading' : mb(row.bytes)}`).join('; ')}`;

test(`${ID} idle after initialize and tools/list, the two MCP servers deep setup writes for a session together hold under 5 MB of physical footprint`, async (ctx: TestContext) => {
  const w = await world();
  const readings: { rows: Row[]; total: number | null }[] = [];
  for (let i = 0; i < READINGS; i++) readings.push(await pair(w));
  for (const [i, r] of readings.entries()) console.log(`${ID} reading ${i + 1} of ${READINGS}: ${shown(r)}`);
  const problem = unfit();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): ${readings.map(shown).join(' | ')}`);
  for (const r of readings) {
    expect(r.rows.filter((row) => row.tools === 0).map((row) => row.name), `each server lists its tools after initialize: ${shown(r)}`).toEqual([]);
    expect(r.total, `each server's physical footprint can be read, and a reading that can't be taken is missing, never 0: ${shown(r)}`).not.toBeNull();
    expect(r.total!, `the two servers a session runs held ${shown(r)}, ${mb(Math.max(0, r.total! - LIMIT))} over the limit of under ${mb(LIMIT)}`).toBeLessThan(LIMIT);
  }
}, 15 * MINUTE); // deadline: hub start, deep setup and three readings, each step bounded above
