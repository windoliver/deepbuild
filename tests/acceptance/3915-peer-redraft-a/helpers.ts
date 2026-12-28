import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const UNPROVED_PEER = '#3915.33253a49';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;

export type Line = { [key: string]: any };
export type Peer = { pid: number; start: string };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)); // deadline: each step of a bounded poll, never a wait on its own

const parse = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d3915p-'));
  made.push(dir);
  return dir;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}

function signal(pid: number, sig: NodeJS.Signals): boolean {
  try {
    process.kill(pid, sig);
    return true;
  } catch {
    return false;
  }
}

export function startOfProcess(pid: number): string {
  return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
}

function realPs(): string {
  const found = execFileSync('/bin/sh', ['-c', 'command -v ps'], { encoding: 'utf8' }).trim();
  if (!found.startsWith('/')) throw Error(`BLOCKED: no ps program on the PATH (${found})`);
  return found;
}

function psThatCannotReadStartOf(dir: string, hidden: number): string {
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  const program = join(bin, 'ps');
  writeFileSync(program, [
    '#!/bin/sh',
    `case " $* " in *" lstart= "*" -p ${hidden} "*) echo "ps: process ${hidden}: start time unreadable" >&2; exit 1 ;; esac`,
    `exec '${realPs()}' "$@"`,
    '',
  ].join('\n'));
  chmodSync(program, 0o755);
  return bin;
}

export interface Hub { pid: number; socket: string; home: string; root: string; tmp: string; child: ChildProcess; stderr: () => string; exit: Promise<void> }

const hubs: Hub[] = [];

export async function startHubThatCannotProve(hidden: number): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: the deep CLI is not built at ${CLI} (npm run build --workspaces)`);
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'cancelled\n');
  const available = join(tmp, 'available');
  writeFileSync(available, '1000000\n');
  const shim = psThatCannotReadStartOf(tmp, hidden);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    PATH: `${shim}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    LC_ALL: 'C',
    DEEP_HUB_TEST_CONFIRM: confirm,
    DEEP_HUB_TEST_CORES: '16',
    DEEP_HUB_TEST_MEM_MB: '64000',
    DEEP_TEST_MEMORY_AVAILABLE_FILE: available,
  });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = `${err}${d}`.slice(-200_000); });
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parse(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    pause(120_000).then(() => undefined), // deadline: a hub that never says ready is BLOCKED, not waited on forever
  ]);
  const hub: Hub = { pid: Number(ready?.pid ?? child.pid), socket: String(ready?.socket ?? ''), home, root, tmp, child, stderr: () => err, exit };
  hubs.push(hub);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return hub;
}

export async function cleanup(): Promise<void> {
  for (const hub of hubs.splice(0)) {
    for (const pid of new Set([hub.pid, hub.child.pid].filter((p): p is number => typeof p === 'number'))) {
      signal(pid, 'SIGTERM');
      const deadline = Date.now() + 15_000; // deadline: a hub that ignores SIGTERM is killed, not waited on forever
      while (alive(pid) && Date.now() < deadline) await pause(50);
      if (alive(pid)) signal(pid, 'SIGKILL');
    }
  }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const tokenOf = (hub: Hub): string => readFileSync(join(hub.root, 'control.token'), 'utf8').trim();

export function gitRepo(): string {
  const dir = join(tempDir(), 'repo');
  mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', dir]);
  writeFileSync(join(dir, 'README.md'), 'repo\n');
  execFileSync('git', ['-C', dir, 'add', 'README.md']);
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'first']);
  return dir;
}

export class Conn {
  readonly lines: Line[] = [];
  ended = false;
  private buffer = '';
  private ids = 0;
  private wakers = new Set<() => void>();
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const raw = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        this.lines.push(parse(raw) ?? { unparsed: raw });
      }
      this.wake();
    });
    sock.on('error', () => { this.ended = true; this.wake(); });
    sock.on('close', () => { this.ended = true; this.wake(); });
  }
  private wake(): void { for (const w of [...this.wakers]) w(); }
  static async open(path: string): Promise<Conn> {
    const conn = new Conn(net.connect(path));
    if (!(await conn.wait(() => conn.lines.length > 0, 10_000))) throw Error(`BLOCKED: no hello line from the hub at ${path}`); // deadline: the hub's own hello comes at connect
    return conn;
  }
  wait(ready: () => boolean, ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const done = (value: boolean) => { clearTimeout(timer); this.wakers.delete(check); resolve(value); };
      const check = () => { if (ready()) done(true); else if (this.ended) done(ready()); };
      const timer = setTimeout(() => done(ready()), ms); // deadline: turns a reply that never comes into a failure
      this.wakers.add(check);
      check();
    });
  }
  send(message: unknown): void { this.sock.write(`${JSON.stringify(message)}\n`); }
  async helloCli(token: string, peer: Peer | undefined): Promise<Line | undefined> {
    const from = this.lines.length;
    this.send({ v: 1, hello: 'cli', token, ...(peer ? { peer } : {}) });
    await this.wait(() => this.lines.length > from, 30_000); // deadline: the hub answers a hello once it has looked for its peer
    return this.lines[from];
  }
  async call(method: string, params: unknown, ms = 60_000): Promise<Line | undefined> {
    const id = `${method}#${++this.ids}`;
    this.send({ v: 1, id, method, params });
    const match = () => this.lines.find((l) => l.id === id && ('result' in l || 'error' in l));
    await this.wait(() => match() !== undefined, ms);
    return match();
  }
  close(): void { this.sock.destroy(); }
}

export function guardedCalls(repo: string): [string, Record<string, unknown>][] {
  return [
    ['lease.wait', { kinds: [], command: 'node --version', cwd: repo }],
    ['lease.gpu', { mode: 'shared', what: 'deep-show', cwd: repo }],
    ['work.approve', { repo, scope: 'work through #1 with Claude Code, one at a time' }],
    ['start.approve', { repo, issues: [1], agents: ['claude-code'], at_once: 1, plan_share: 100 }],
    ['env.up', { worktree: repo }],
    ['env.down', { worktree: repo }],
  ];
}

export async function replies(hub: Hub, peer: Peer | undefined, calls: [string, Record<string, unknown>][]): Promise<{ hello: Line | undefined; answered: { method: string; reply: Line | undefined }[] }> {
  const conn = await Conn.open(hub.socket);
  try {
    const hello = await conn.helloCli(tokenOf(hub), peer);
    const answered: { method: string; reply: Line | undefined }[] = [];
    for (const [method, params] of calls) answered.push({ method, reply: await conn.call(method, params) });
    return { hello, answered };
  } finally {
    conn.close();
  }
}
