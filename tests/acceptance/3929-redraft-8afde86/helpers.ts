import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import * as net from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

export type Line = { [key: string]: unknown };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CLI = join(REPO, 'packages/cli/dist/main.js');

export function bound(ms: number): Promise<void> {
  // deadline: only raced against the event a test waits for, so a hang becomes a result
  return new Promise<void>((done) => { setTimeout(done, ms).unref(); });
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d3929-'));
  made.push(dir);
  return dir;
}

const groups = new Set<number>();
const children = new Set<ChildProcess>();
const ended = (c: ChildProcess): boolean => c.exitCode !== null || c.signalCode !== null;
const exitOf = (c: ChildProcess): Promise<void> => (ended(c) ? Promise.resolve() : new Promise((done) => c.once('exit', () => done())));

export function signalGroup(pgid: number, signal: NodeJS.Signals): void {
  if (Number.isSafeInteger(pgid) && pgid > 1) try { process.kill(-pgid, signal); } catch { }
}

async function stopEverything(): Promise<void> {
  for (const pgid of groups) { signalGroup(pgid, 'SIGCONT'); signalGroup(pgid, 'SIGKILL'); }
  for (const child of children) if (!ended(child)) try { child.kill('SIGKILL'); } catch { }
  await Promise.race([Promise.all([...children].map(exitOf)), bound(10_000)]);
  groups.clear();
  children.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
afterAll(stopEverything, 60_000);

export function cleanEnv(home: string, bin?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(CLAUDE|CURSOR|GROK|CODEX|ANTHROPIC|OPENAI|AWS_BEARER|DEEP_|XDG_|GIT_)/.test(key)) continue;
    if (['AI_AGENT', 'NODE_OPTIONS', 'MAKEFLAGS', 'CARGO_MAKEFLAGS', 'MFLAGS'].includes(key)) continue;
    env[key] = value;
  }
  env['HOME'] = home;
  env['PATH'] = `${bin ? `${bin}:` : ''}${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`;
  env['LC_ALL'] = 'C';
  return env;
}

function cargoBuild(args: string[]): Promise<string> {
  return new Promise((done) => {
    const child = spawn('cargo', ['build', '--locked', ...args], { cwd: REPO, env: process.env, stdio: ['ignore', 'ignore', 'pipe'] });
    children.add(child);
    let err = '';
    child.stderr.setEncoding('utf8').on('data', (d: string) => (err += d));
    child.on('close', (code) => done(code === 0 ? '' : `cargo build ${args.join(' ')} failed: ${err.slice(-3000)}`));
    child.on('error', (e) => done(`cargo build ${args.join(' ')} failed: ${e.message}`));
  });
}

let showBuilt: Promise<string> | undefined;
export function deepShow(): Promise<string> {
  showBuilt ??= cargoBuild(['--bin', 'deep-show']).then((failed) => {
    if (failed) throw Error(failed);
    const bin = join(tempDir(), 'deep-show');
    copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
    return bin;
  });
  return showBuilt;
}

let hookBuilt: Promise<void> | undefined;
function deepHook(): Promise<void> {
  hookBuilt ??= cargoBuild(['-p', 'deep-hook']).then((failed) => { if (failed) throw Error(failed); });
  return hookBuilt;
}

export function leaseFileIn(home: string): string {
  return join(home, '.cache', 'deepbuild-gpu', 'lease');
}

export function writeLeaseFile(home: string, content: string): void {
  mkdirSync(dirname(leaseFileIn(home)), { recursive: true });
  writeFileSync(leaseFileIn(home), content);
}

export function deadPid(): number {
  return spawnSync('/bin/true').pid!;
}

function kitScenario(evidence: string): Line {
  return {
    evidence,
    sessions: {},
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }],
    panels: { main: { rect: [0, 0, 640, 360] } },
    docs: {},
    calls: [{ call: 'kit', backends: ['gpu'] }],
  };
}

export interface KitEnd { code: number | null; signal: string | null; stdout: string; stderr: string; at: number; lease: Line | undefined }

export interface Kit {
  group: number;
  done: Promise<KitEnd>;
  finished(): boolean;
  endedAt(): number | undefined;
}

export function startKit(bin: string, home: string, prefix: string[] = []): Kit {
  const [command, ...args] = [...prefix, bin, 'run'];
  const child = spawn(command!, args, { cwd: REPO, env: cleanEnv(home), stdio: ['pipe', 'pipe', 'pipe'], detached: true });
  children.add(child);
  groups.add(child.pid!);
  let stdout = '';
  let stderr = '';
  let at: number | undefined;
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  child.stdin!.on('error', () => undefined);
  child.stdin!.end(`${JSON.stringify(kitScenario(tempDir()))}\n`);
  const done = new Promise<KitEnd>((finish) => child.on('close', (code, signal) => {
    at = Date.now();
    finish({ code, signal, stdout, stderr, at, lease: kitLease(stdout) });
  }));
  return { group: child.pid!, done, finished: () => at !== undefined, endedAt: () => at };
}

function kitLease(stdout: string): Line | undefined {
  try {
    const answer = JSON.parse(stdout.trim().split('\n')[0] ?? '') as Line;
    const replies = answer['replies'] as Line[] | undefined;
    const lease = replies?.[0]?.['lease'];
    return typeof lease === 'object' && lease !== null ? (lease as Line) : undefined;
  } catch {
    return undefined;
  }
}

export async function endOf(kit: Kit, ms: number): Promise<KitEnd | undefined> {
  return Promise.race([kit.done, bound(ms).then(() => undefined)]);
}

export function stopKit(kit: Kit): void {
  signalGroup(kit.group, 'SIGCONT');
  signalGroup(kit.group, 'SIGKILL');
}

export const tookTheFile = (lease: Line | undefined): boolean => lease?.['gpu'] === true && lease['from'] === 'file';

export class LeaseFileWatch {
  readonly seen: { at: number; pid: string | null }[] = [];
  private readonly watcher: FSWatcher;
  constructor(readonly file: string) {
    mkdirSync(dirname(file), { recursive: true });
    const look = (): void => {
      let pid: string | null = null;
      try { pid = readFileSync(file, 'utf8').trim() || null; } catch { }
      this.seen.push({ at: Date.now(), pid });
    };
    this.watcher = watch(dirname(file), (_event, name) => { if (name === null || name === basename(file)) look(); });
    look();
  }
  named(pid: number | undefined, before = Infinity): boolean {
    return pid !== undefined && this.seen.some((s) => s.pid === String(pid) && s.at <= before);
  }
  stop(): void { this.watcher.close(); }
}

export async function traceShows(file: string, pattern: RegExp, ms: number, orEnd: Promise<unknown>): Promise<RegExpMatchArray | null> {
  const read = (): RegExpMatchArray | null => { try { return readFileSync(file, 'utf8').match(pattern); } catch { return null; } };
  let watcher: FSWatcher | undefined;
  const shown = new Promise<RegExpMatchArray | null>((done) => {
    watcher = watch(dirname(file), () => { const m = read(); if (m) done(m); });
    const m = read();
    if (m) done(m);
  });
  const result = await Promise.race([shown, orEnd.then(() => read()), bound(ms).then(() => read())]);
  watcher?.close();
  return result;
}

export function straceWorks(): string | null {
  if (process.platform !== 'linux') return `INCONCLUSIVE: this machine runs ${process.platform}; the waiters' schedule is set with strace, which runs on Linux`;
  const probe = spawnSync('strace', ['-qq', '-e', 'trace=kill', '-e', 'inject=kill:delay_enter=1000', '/bin/true'], { encoding: 'utf8' });
  return probe.status === 0 ? null : `BLOCKED: strace can't trace a child here: ${probe.error?.message ?? probe.stderr}`;
}

class Conn {
  private buffer = '';
  private readonly lines: Line[] = [];
  private readonly wakers = new Set<() => void>();
  private ids = 0;
  private closed = false;
  constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        try { this.lines.push(JSON.parse(this.buffer.slice(0, i)) as Line); } catch { }
        this.buffer = this.buffer.slice(i + 1);
      }
      for (const w of [...this.wakers]) w();
    });
    const end = (): void => { this.closed = true; for (const w of [...this.wakers]) w(); };
    sock.on('error', end);
    sock.on('close', end);
  }
  next(match: (l: Line) => boolean, ms: number): Promise<Line | undefined> {
    return new Promise((done) => {
      let fn: () => void = () => undefined;
      const finish = (v: Line | undefined): void => { this.wakers.delete(fn); done(v); };
      fn = () => { const i = this.lines.findIndex(match); if (i >= 0) finish(this.lines.splice(i, 1)[0]); else if (this.closed) finish(undefined); };
      this.wakers.add(fn);
      void bound(ms).then(() => finish(undefined));
      fn();
    });
  }
  async call(method: string, params: Line): Promise<Line | undefined> {
    const id = `${method}#${++this.ids}`;
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    return this.next((l) => l['id'] === id, 30_000);
  }
  close(): void { this.sock.destroy(); }
}

export interface Hub { group: number; socket: string; root: string; exited: Promise<void> }

export async function startHub(home: string): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: the deep CLI is not built at ${CLI} (npm run build --workspaces)`);
  await deepHook();
  const bin = join(dirname(home), 'bin');
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\n[ "$1 $2" = "plugin list" ] && echo '[]'\nexit 0\n`, { mode: 0o755 });
  const env = { ...cleanEnv(home, bin), DEEP_HUB_TEST_CORES: '12' };
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  children.add(child);
  groups.add(child.pid!);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await new Promise<Line | undefined>((done) => {
    let first = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      first += d;
      if (first.includes('\n')) { try { done(JSON.parse(first.split('\n')[0]!) as Line); } catch { done(undefined); } }
    });
    child.on('exit', () => done(undefined));
    void bound(180_000).then(() => done(undefined));
  });
  if (ready?.['ready'] !== true) throw Error(`BLOCKED: the hub didn't start: ${err.slice(0, 2000)}`);
  return { group: child.pid!, socket: String(ready['socket']), root: join(home, '.deepbuild'), exited: exitOf(child) };
}

export async function holdExclusiveGpuLease(hub: Hub): Promise<{ conn: Conn; reply: Line | undefined }> {
  const sock = net.connect(hub.socket);
  const conn = new Conn(sock);
  await conn.next((l) => 'hello' in l, 10_000);
  sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
  await conn.next((l) => 'role' in l || 'error' in l, 10_000);
  const reply = await conn.call('lease.gpu', { mode: 'exclusive', what: 'the #3929 holder', cwd: REPO });
  return { conn, reply: reply?.['result'] as Line | undefined };
}
