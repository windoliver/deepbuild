import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOOK_GONE = '#3915.a386e3e8';
export const REBUILD = 'cargo build --locked -p deep-hook';
export const GENERIC = 'Run it again from your own terminal';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const NODE = process.execPath;

export type Line = { [key: string]: any };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)); // deadline: each step of a bounded poll or a bounded race, never a wait on its own

const parse = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d3915a-'));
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

function signal(pid: number, sig: NodeJS.Signals): void {
  try {
    process.kill(pid, sig);
  } catch {
    return;
  }
}

function builtDeepHook(): string {
  const built = ['release', 'debug'].map((profile) => join(REPO, 'target', profile, 'deep-hook')).filter((path) => existsSync(path));
  if (!built.length) throw Error(`BLOCKED: no deep-hook is built under ${join(REPO, 'target')}; run ${REBUILD} first`);
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
}

function linkEach(from: string, to: string, skip: (name: string) => boolean): void {
  for (const name of readdirSync(from)) if (!skip(name)) symlinkSync(join(from, name), join(to, name));
}

function copyOfTheCheckout(at: string): void {
  for (const built of ['packages/hub/dist/index.js', 'packages/cli/dist/main.js', 'node_modules/@deepbuild']) {
    if (!existsSync(join(REPO, built))) throw Error(`BLOCKED: ${built} is missing; run npm ci and npm run build --workspaces first`);
  }
  const hook = builtDeepHook();
  mkdirSync(at);
  linkEach(REPO, at, (name) => ['packages', 'node_modules', 'target'].includes(name));
  mkdirSync(join(at, 'target'));
  for (const name of readdirSync(join(REPO, 'target'))) {
    if (name !== 'debug' && name !== 'release') { symlinkSync(join(REPO, 'target', name), join(at, 'target', name)); continue; }
    mkdirSync(join(at, 'target', name));
    linkEach(join(REPO, 'target', name), join(at, 'target', name), (entry) => entry === 'deep-hook');
  }
  if (!existsSync(join(at, 'target', 'debug'))) mkdirSync(join(at, 'target', 'debug'));
  copyFileSync(hook, join(at, 'target', 'debug', 'deep-hook'));
  chmodSync(join(at, 'target', 'debug', 'deep-hook'), 0o755);
  mkdirSync(join(at, 'packages'));
  for (const name of readdirSync(join(REPO, 'packages'))) {
    if (name !== 'hub' && name !== 'cli') { symlinkSync(join(REPO, 'packages', name), join(at, 'packages', name)); continue; }
    mkdirSync(join(at, 'packages', name));
    linkEach(join(REPO, 'packages', name), join(at, 'packages', name), (entry) => entry === 'dist');
    cpSync(join(REPO, 'packages', name, 'dist'), join(at, 'packages', name, 'dist'), { recursive: true });
  }
  mkdirSync(join(at, 'node_modules'));
  linkEach(join(REPO, 'node_modules'), join(at, 'node_modules'), (name) => name === '@deepbuild');
  mkdirSync(join(at, 'node_modules', '@deepbuild'));
  for (const name of readdirSync(join(REPO, 'node_modules', '@deepbuild'))) {
    const real = realpathSync(join(REPO, 'node_modules', '@deepbuild', name));
    const inPackages = dirname(real) === realpathSync(join(REPO, 'packages'));
    symlinkSync(inPackages ? join(at, 'packages', basename(real)) : real, join(at, 'node_modules', '@deepbuild', name));
  }
}

export interface Hub { pid: number; socket: string; home: string; root: string; copy: string; cli: string; env: NodeJS.ProcessEnv; child: ChildProcess; stderr: () => string }

const hubs: Hub[] = [];

export async function startHubFromCopy(): Promise<Hub> {
  const tmp = tempDir();
  const copy = join(tmp, 'c');
  copyOfTheCheckout(copy);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'cancelled\n');
  const available = join(tmp, 'available');
  writeFileSync(available, '1000000\n');
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    LC_ALL: 'C',
    DEEP_HUB_TEST_CONFIRM: confirm,
    DEEP_HUB_TEST_CORES: '16',
    DEEP_HUB_TEST_MEM_MB: '64000',
    DEEP_TEST_MEMORY_AVAILABLE_FILE: available,
  });
  const cli = join(copy, 'packages/cli/dist/main.js');
  const child = spawn(NODE, [cli, 'hub', 'run'], { cwd: copy, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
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
  const hub: Hub = { pid: Number(ready?.pid ?? child.pid), socket: String(ready?.socket ?? ''), home, root, copy, cli, env, child, stderr: () => err };
  hubs.push(hub);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start from the copy: ${err.slice(-1500)}`);
  return hub;
}

export function removeTargetLikeCargoClean(hub: Hub): void {
  rmSync(join(hub.copy, 'target'), { recursive: true, force: true });
  if (existsSync(join(hub.copy, 'target'))) throw Error(`BLOCKED: ${join(hub.copy, 'target')} could not be removed`);
}

export const hookOfCopy = (hub: Hub): string => join(hub.copy, 'target', 'debug', 'deep-hook');

export const tokenOf = (hub: Hub): string => readFileSync(join(hub.root, 'control.token'), 'utf8').trim();

export const thisProcess = (): { pid: number; start: string } => ({
  pid: process.pid,
  start: execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim(),
});

export function makeCheckout(): string {
  const dir = join(tempDir(), 'w');
  mkdirSync(dir);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  return dir;
}

export interface Ran { code: number | null; stdout: string; stderr: string }

export function runDeep(hub: Hub, args: string[], ms: number): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [hub.cli, ...args], { cwd: hub.home, env: hub.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
    const timer = setTimeout(() => { if (child.pid) signal(child.pid, 'SIGKILL'); }, ms); // deadline: a deep command that hangs fails instead of holding the test
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

export async function cleanup(): Promise<void> {
  for (const hub of hubs.splice(0)) {
    for (const pid of new Set([hub.pid, hub.child.pid].filter((p): p is number => typeof p === 'number' && p > 0))) {
      signal(pid, 'SIGTERM');
      const deadline = Date.now() + 15_000; // deadline: a hub that ignores SIGTERM is killed, not waited on forever
      while (alive(pid) && Date.now() < deadline) await pause(50);
      if (alive(pid)) signal(pid, 'SIGKILL');
    }
  }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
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
  async helloAsCli(token: string, peer: { pid: number; start: string }): Promise<Line | undefined> {
    const from = this.lines.length;
    this.send({ v: 1, hello: 'cli', token, peer });
    await this.wait(() => this.lines.length > from, 30_000); // deadline: the hub answers a hello once it has read its peer
    return this.lines[from];
  }
  async call(method: string, params: unknown, ms: number): Promise<Line | undefined> {
    const id = `${method}#${++this.ids}`;
    this.send({ v: 1, id, method, params });
    const match = () => this.lines.find((l) => l.id === id && ('result' in l || 'error' in l));
    await this.wait(() => match() !== undefined, ms);
    return match();
  }
  close(): void { this.sock.destroy(); }
}
