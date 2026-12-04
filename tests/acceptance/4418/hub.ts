import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');

export function deadline(ms: number): { passed: Promise<false>; clear(): void } {
  let timer: NodeJS.Timeout | undefined;
  // deadline: bounds a wait on an event, so a hang becomes a failure naming what never came
  const passed = new Promise<false>((done) => { timer = setTimeout(() => done(false), ms); });
  return { passed, clear: () => clearTimeout(timer) };
}

export async function within<T>(event: Promise<T>, ms: number): Promise<T | false> {
  const limit = deadline(ms);
  try {
    return await Promise.race([event, limit.passed]);
  } finally {
    limit.clear();
  }
}

export function until(probe: () => boolean, watched: string[], ms: number): Promise<boolean> {
  return new Promise((done) => {
    const watchers: FSWatcher[] = [];
    const limit = deadline(ms);
    let settled = false;
    const finish = (held: boolean) => {
      if (settled) return;
      settled = true;
      limit.clear();
      for (const w of watchers) w.close();
      done(held);
    };
    const check = () => {
      let held = false;
      try { held = probe(); } catch { }
      if (held) finish(true);
    };
    for (const path of watched) watchers.push(watch(path, check));
    void limit.passed.then(() => finish(probe()));
    check();
  });
}

const made: string[] = [];
const owned = new Map<number, Promise<void>>();

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh4418-'));
  made.push(dir);
  return dir;
}

export function makeHome(): string {
  const home = join(tempDir(), 'h');
  mkdirSync(join(home, '.deepbuild', 'spool'), { recursive: true, mode: 0o700 });
  return home;
}

export const rootOf = (home: string) => join(home, '.deepbuild');
export const spoolOf = (home: string) => join(rootOf(home), 'spool');

export function own(child: ChildProcess): Promise<void> {
  const exit = new Promise<void>((done) => {
    if (child.exitCode !== null || child.signalCode !== null) done();
    else child.once('exit', () => done());
  });
  if (child.pid) owned.set(child.pid, exit);
  return exit;
}

export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export async function cleanup(): Promise<void> {
  for (const pid of owned.keys()) {
    try { process.kill(pid, 'SIGCONT'); } catch { }
    try { process.kill(pid, 'SIGTERM'); } catch { }
  }
  await within(Promise.all(owned.values()), 3000);
  for (const pid of owned.keys()) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  await within(Promise.all(owned.values()), 3000);
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function needsBuilds(): void {
  if (!existsSync(CLI)) throw Error('BLOCKED: packages/cli/dist/main.js is missing; build the workspaces first');
  if (!existsSync(DEEP_HOOK)) throw Error('BLOCKED: target/debug/deep-hook is missing; build it first: cargo build -p deep-hook');
}

export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('ANTHROPIC_') || key.startsWith('CLAUDE_') || key === 'NODE_OPTIONS' || key.startsWith('VITEST')) continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export function pointHooksAt(home: string, socket: string): void {
  writeFileSync(join(rootOf(home), 'config.json'), `${JSON.stringify({ hub: { address: `unix:${socket}` } })}\n`);
}

export function aimApiCallsAt(home: string, port: number): void {
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({ env: { ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}` } }));
}

export interface Listener { port: number; connections(): number; close(): Promise<void> }
export async function countingListener(): Promise<Listener> {
  let count = 0;
  const server = net.createServer((socket) => {
    count++;
    socket.destroy();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    port: (server.address() as net.AddressInfo).port,
    connections: () => count,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
}

export interface Session { id: string; cwd: string; transcript: string }
export function newSession(home: string): Session {
  const id = randomUUID();
  const cwd = join(dirname(home), 'work');
  mkdirSync(cwd, { recursive: true });
  const transcript = join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return { id, cwd, transcript };
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function ulid(at = Date.now()): string {
  let s = '';
  for (let t = BigInt(at), i = 0; i < 10; i++, t >>= 5n) s = CROCKFORD[Number(t & 31n)] + s;
  for (let i = 0; i < 16; i++) s += CROCKFORD[Math.floor(Math.random() * 32)];
  return s;
}

export function hookPayload(s: Session, event: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const base: Record<string, unknown> = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default' };
  if (event === 'SessionStart') Object.assign(base, { source: 'startup', model: 'claude-haiku-5-5' });
  if (event === 'UserPromptSubmit') Object.assign(base, { prompt: 'run the tests', prompt_id: 'p1' });
  if (event === 'PreToolUse') Object.assign(base, { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${randomBytes(12).toString('hex')}` });
  return { ...base, ...extra };
}

export interface Spooled { id: string; seq: string; line: string }
let stamps = 0n;
export function spooledRequest(s: Session, event: string, extra: Record<string, unknown> = {}): Spooled {
  const id = ulid();
  const seq = String(BigInt(Date.now()) * 1_000_000n + ++stamps);
  const line = `${JSON.stringify({ v: 1, agent: 'claude-code', event, seq, id, pid: process.pid, ppid: process.pid, matched: [], payload: hookPayload(s, event, extra) })}\n`;
  return { id, seq, line };
}

export interface HubProc { child: ChildProcess; pid: number; stderr(): string; ready: Promise<boolean>; exit: Promise<void> }
export function spawnHub(home: string, o: { vfs?: Record<string, unknown>; plant?: string } = {}): HubProc {
  const env = childEnv(home, { DEEP_HUB_TEST_VFS: o.vfs && JSON.stringify(o.vfs), DEEP_HUB_PLANT: o.plant });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const exit = own(child);
  let err = '';
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = new Promise<boolean>((done) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) done(/"ready":\s*true/.test(out.split('\n')[0]!));
    });
    void exit.then(() => done(false));
  });
  return { child, pid: child.pid!, stderr: () => err, ready, exit };
}

export async function startHub(home: string, o: { vfs?: Record<string, unknown>; plant?: string } = {}): Promise<HubProc> {
  const hub = spawnHub(home, o);
  const ready = await within(hub.ready, 60_000);
  if (!ready) throw Error(`BLOCKED: the hub didn't start: ${hub.stderr().slice(0, 2000)}`);
  return hub;
}

export async function stopHub(hub: HubProc): Promise<void> {
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  if ((await within(hub.exit.then(() => true), 20_000)) === false) try { process.kill(hub.pid, 'SIGKILL'); } catch { }
  await hub.exit;
}

export async function waitForExit(hub: HubProc, ms: number): Promise<boolean> {
  return within(hub.exit.then(() => true), ms);
}

export interface Row { id: string; kind: string; seq: string | null; text: string }
export function recorded(home: string): Row[] {
  const file = join(rootOf(home), 'ledger.db');
  if (!existsSync(file)) return [];
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db.prepare('SELECT * FROM events ORDER BY log_pos');
    rows.setReadBigInts(true);
    return (rows.all() as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      kind: String(row.kind),
      seq: row.seq === null || row.seq === undefined ? null : String(row.seq),
      text: JSON.stringify(row, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value)),
    }));
  } finally {
    db.close();
  }
}

export interface Point { n: number; kind: string; mode?: string }
export const pointsOf = (file: string): Point[] => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Point) : []);
