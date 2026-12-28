import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const NODE = process.execPath;

export type Json = { [key: string]: unknown };

export function decidesOnLinuxOnly(): void {
  if (process.platform !== 'linux') {
    throw Error(`INCONCLUSIVE: this machine runs ${process.platform}; this suite decides on Linux (the Spark) alone, reading the kernel's lock table /proc/locks and each kit's open files under /proc`);
  }
}

export function bound(ms: number): Promise<void> {
  // deadline: every caller polls for or races the event it needs, so this timer only ends a wait that would hang
  return new Promise((done) => { setTimeout(done, ms); });
}

export async function pollUntil<T>(read: () => T | undefined, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const seen = read();
    if (seen !== undefined) return seen;
    if (Date.now() >= end) return undefined;
    await bound(25);
  }
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d3929r2-'));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const groups = new Map<number, ChildProcess>();
const ended = (c: ChildProcess): boolean => c.exitCode !== null || c.signalCode !== null;
export const exitOf = (c: ChildProcess): Promise<void> => (ended(c) ? Promise.resolve() : new Promise((done) => { c.once('exit', () => done()); }));

function startGroup(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
  if (!child.pid || child.pid <= 0) throw Error(`BLOCKED: ${command} did not start`);
  groups.set(child.pid, child);
  child.stdin!.on('error', () => undefined);
  return child;
}

export function signalGroup(pgid: number, signal: NodeJS.Signals): void {
  if (pgid <= 0) return;
  try { process.kill(-pgid, signal); } catch { }
}

export async function killGroup(pgid: number): Promise<void> {
  const child = groups.get(pgid);
  signalGroup(pgid, 'SIGCONT');
  signalGroup(pgid, 'SIGKILL');
  if (child) await Promise.race([exitOf(child), bound(10_000)]);
  groups.delete(pgid);
}

afterEach(async () => {
  await Promise.all([...groups.keys()].map((pgid) => killGroup(pgid)));
}, 60_000);

const MARKERS = /^(CLAUDE|CURSOR|GROK|CODEX|ANTHROPIC|OPENAI|AWS_BEARER|DEEP_|XDG_)/;
function cleanEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (MARKERS.test(key) || key === 'AI_AGENT' || key === 'NODE_OPTIONS' || key.startsWith('GIT_') || key === 'MAKEFLAGS' || key === 'CARGO_MAKEFLAGS' || key === 'MFLAGS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, LC_ALL: 'C', ...extra };
}

export function useShow(): () => string {
  let bin = '';
  let error = '';
  beforeAll(() => {
    const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
    if (run.status !== 0) { error = `BLOCKED: cargo build --locked --bin deep-show failed: ${(run.stderr ?? run.error?.message ?? '').slice(-3000)}`; return; }
    bin = join(tempDir(), 'deep-show');
    copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  }, 3_100_000);
  return () => {
    if (error) throw Error(error);
    return bin;
  };
}

const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
const gpuKitScenario = (evidence: string): Json => ({
  evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 640, 360] } }, docs: {}, calls: [{ call: 'kit', backends: ['gpu'] }],
});

export interface Kit { pid: number; child: ChildProcess; stdout(): string; exited(): boolean }
export function startGpuKit(show: string, home: string): Kit {
  const evidence = join(tempDir(), 'evidence');
  mkdirSync(evidence);
  const child = startGroup(show, ['run'], REPO, cleanEnv(home));
  let stdout = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
  child.stderr!.resume();
  child.stdin!.end(`${JSON.stringify(gpuKitScenario(evidence))}\n`);
  return { pid: child.pid!, child, stdout: () => stdout, exited: () => ended(child) };
}

export function kitLeaseReply(kit: Kit): Json | undefined {
  try {
    const answer = JSON.parse(kit.stdout().split('\n').find((l) => l.trim()) ?? '') as Json;
    const reply = (answer.replies as Json[] | undefined)?.[0];
    return reply?.lease as Json | undefined;
  } catch {
    return undefined;
  }
}

export const leaseDir = (home: string): string => join(home, '.cache', 'deepbuild-gpu');

export function pidInLeaseFile(home: string): number | undefined {
  try {
    const text = readFileSync(join(leaseDir(home), 'lease'), 'utf8').trim();
    return /^\d+$/.test(text) ? Number(text) : undefined;
  } catch {
    return undefined;
  }
}

function flockedInodesOf(pid: number): Set<string> {
  const inodes = new Set<string>();
  for (const line of readFileSync('/proc/locks', 'utf8').split('\n')) {
    const f = line.trim().split(/\s+/);
    if (f[1] !== 'FLOCK' || Number(f[4]) !== pid) continue;
    const inode = f[5]?.split(':')[2];
    if (inode) inodes.add(inode);
  }
  return inodes;
}

export function filesFlockedIn(dir: string, pid: number): string[] {
  const inodes = flockedInodesOf(pid);
  if (!inodes.size) return [];
  let fds: string[];
  try { fds = readdirSync(`/proc/${pid}/fd`); } catch { return []; }
  const held: string[] = [];
  for (const fd of fds) {
    try {
      const target = readlinkSync(`/proc/${pid}/fd/${fd}`).replace(/ \(deleted\)$/, '');
      if (!target.startsWith(`${dir}/`)) continue;
      if (inodes.has(statSync(`/proc/${pid}/fd/${fd}`, { bigint: true }).ino.toString())) held.push(target);
    } catch { }
  }
  return held;
}

export const holdsKernelFlockOnLease = (home: string, pid: number): boolean => filesFlockedIn(leaseDir(home), pid).length > 0;
export const holdsFileLease = (home: string, pid: number): boolean => pidInLeaseFile(home) === pid || holdsKernelFlockOnLease(home, pid);

export function startFlockCommandHolding(file: string): number {
  if (!existsSync('/usr/bin/flock') && !existsSync('/bin/flock')) throw Error('INCONCLUSIVE: util-linux flock(1) is not installed here, so the lock reader cannot be shown a known holder');
  return startGroup('flock', ['-x', file, 'sleep', '600'], dirname(file), process.env).pid!;
}

export interface World { home: string; bin: string }
export function world(): World {
  const dir = tempDir();
  const home = join(dir, 'h');
  const bin = join(dir, 'bin');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(bin);
  writeFileSync(join(bin, 'deep'), `#!/bin/sh\nexec '${NODE}' '${CLI}' "$@"\n`, { mode: 0o755 });
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\n[ "$1 $2" = "plugin list" ] && echo '[]'\nexit 0\n`, { mode: 0o755 });
  return { home, bin };
}

export interface Hub { pid: number; child: ChildProcess; socket: string; token: string }
export async function startHub(w: World): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: the deep CLI is not built at ${CLI} (npm ci, then npm run build --workspaces)`);
  const env = cleanEnv(w.home, {
    PATH: `${w.bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    SHELL: '/bin/sh',
    RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'),
    CARGO_HOME: process.env.CARGO_HOME ?? join(homedir(), '.cargo'),
    DEEP_HUB_TEST_CORES: '12',
  });
  const child = startGroup(NODE, [CLI, 'hub', 'run'], REPO, env);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err += d; });
  let out = '';
  const ready = await Promise.race([
    new Promise<Json | undefined>((done) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) { try { done(JSON.parse(out.split('\n')[0]!) as Json); } catch { done(undefined); } }
      });
      child.once('exit', () => done(undefined));
    }),
    bound(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start within 120 s: ${out.slice(0, 500)} ${err.slice(-1500)}`);
  const token = readFileSync(join(w.home, '.deepbuild', 'control.token'), 'utf8').trim();
  return { pid: child.pid!, child, socket: String(ready.socket), token };
}

export async function killHub(hub: Hub): Promise<void> {
  await killGroup(hub.pid);
}

export function freezeHub(hub: Hub): void {
  signalGroup(hub.pid, 'SIGSTOP');
}

export interface CliConnection { call(method: string, params: Json): Promise<Json>; close(): void }
export async function openCli(hub: Hub): Promise<CliConnection> {
  const sock = net.connect(hub.socket);
  const lines: Json[] = [];
  const wakers = new Set<() => void>();
  let buffer = '';
  let closed = false;
  sock.setEncoding('utf8');
  sock.on('data', (chunk: string) => {
    buffer += chunk;
    let i: number;
    while ((i = buffer.indexOf('\n')) >= 0) {
      try { lines.push(JSON.parse(buffer.slice(0, i)) as Json); } catch { }
      buffer = buffer.slice(i + 1);
    }
    for (const w of [...wakers]) w();
  });
  const end = (): void => { closed = true; for (const w of [...wakers]) w(); };
  sock.on('error', end);
  sock.on('close', end);
  const next = (match: (l: Json) => boolean, what: string): Promise<Json> => new Promise((done, fail) => {
    const check = (): void => {
      const found = lines.find(match);
      if (found) { wakers.delete(check); done(found); } else if (closed) { wakers.delete(check); fail(Error(`BLOCKED: the hub closed the connection before ${what}`)); }
    };
    wakers.add(check);
    check();
  });
  const within = async <T>(p: Promise<T>, what: string): Promise<T> => {
    const late = Symbol('late');
    const got = await Promise.race([p, bound(30_000).then(() => late)]);
    if (got === late) throw Error(`BLOCKED: no ${what} from the hub within 30 s`);
    return got as T;
  };
  await within(next((l) => l.hello === 'deep-hub', 'hello'), 'hello');
  const start = spawnSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).stdout.trim();
  sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: hub.token, peer: { pid: process.pid, start } })}\n`);
  const role = await within(next((l) => 'role' in l || 'error' in l, 'the cli role'), 'cli role');
  if (role.role !== 'cli') throw Error(`BLOCKED: the hub refused the cli hello: ${JSON.stringify(role)}`);
  let ids = 0;
  return {
    async call(method, params) {
      const id = `${method}#${++ids}`;
      sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      const reply = await within(next((l) => l.id === id, method), `reply to ${method}`);
      if ('error' in reply) throw Error(`BLOCKED: ${method} refused: ${JSON.stringify(reply.error)}`);
      return reply.result as Json;
    },
    close() { sock.destroy(); },
  };
}

export async function holdTableGpuLeaseExclusive(hub: Hub): Promise<{ conn: CliConnection; reply: Json }> {
  const conn = await openCli(hub);
  let reply = await conn.call('lease.gpu', { mode: 'exclusive', what: 'the #3929 test holder', cwd: REPO });
  const end = Date.now() + 60_000;
  while (reply.status === 'waiting' && Date.now() < end) {
    await bound(250);
    reply = await conn.call('lease.gpu', { ticket: reply.ticket, secret: reply.secret });
  }
  expect(reply.status, `the hub grants this test the table's exclusive GPU lease: ${JSON.stringify(reply)}`).toBe('granted');
  expect((reply.lease as Json | undefined)?.mode, `the granted lease is exclusive: ${JSON.stringify(reply)}`).toBe('exclusive');
  return { conn, reply };
}

export function emptyFileAt(file: string): string {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  return file;
}
