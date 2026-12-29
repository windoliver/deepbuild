import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CLI, Conn, NODE, REPO, type Line } from '../3914/helpers.ts';

export { Conn, type Line };
export const CRITERION = '#3915.33253a49';
export const SIX = ['lease.wait', 'lease.gpu', 'work.approve', 'start.approve', 'env.up', 'env.down'] as const;
export type Method = (typeof SIX)[number];
export interface Peer { pid: number; start: string }

const REAL_PS = ['/bin/ps', '/usr/bin/ps'].find((p) => existsSync(p)) ?? 'ps';
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)); // deadline: each step of a bounded poll, never a wait on its own

const parse = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

export const deepHookBuilt = (): boolean => ['release', 'debug'].some((p) => existsSync(join(REPO, 'target', p, 'deep-hook')));

export const ownProcess = (): Peer => ({
  pid: process.pid,
  start: execFileSync(REAL_PS, ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim(),
});

export interface Hub { pid: number; socket: string; root: string; tmp: string; child: ChildProcess; failReads(): void; restoreReads(): void; refusedReads(): string[] }

const hubs: Hub[] = [];
const dirs: string[] = [];

function processTableStub(tmp: string): Pick<Hub, 'failReads' | 'restoreReads' | 'refusedReads'> & { bin: string } {
  const bin = join(tmp, 'bin');
  mkdirSync(bin, { recursive: true });
  const flag = join(tmp, 'ps-fails');
  const log = join(tmp, 'ps-refused.log');
  const stub = join(bin, 'ps');
  writeFileSync(stub, [
    '#!/bin/sh',
    `if [ -e '${flag}' ]; then printf 'ps %s\\n' "$*" >> '${log}'; echo 'ps: the process table cannot be read' >&2; exit 1; fi`,
    `exec '${REAL_PS}' "$@"`,
    '',
  ].join('\n'));
  chmodSync(stub, 0o755);
  return {
    bin,
    failReads: () => { rmSync(log, { force: true }); writeFileSync(flag, ''); },
    restoreReads: () => rmSync(flag, { force: true }),
    refusedReads: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
  };
}

export async function startHub(): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: the deep CLI is not built at ${CLI} (npm run build --workspaces)`);
  if (!deepHookBuilt()) throw Error('BLOCKED: no deep-hook is built under target/, so the hub could prove no peer even with its process table readable (cargo build --locked -p deep-hook)');
  const tmp = realpathSync(mkdtempSync('/tmp/d3915pb-'));
  dirs.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'cancelled\n');
  const available = join(tmp, 'available');
  writeFileSync(available, '1000000\n');
  const reads = processTableStub(tmp);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    PATH: `${reads.bin}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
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
  const hub: Hub = { pid: Number(ready?.pid ?? child.pid), socket: String(ready?.socket ?? ''), root, tmp, child, ...reads };
  hubs.push(hub);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return hub;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync(REAL_PS, ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}

export async function stopHubs(): Promise<void> {
  for (const hub of hubs.splice(0)) {
    hub.restoreReads();
    for (const pid of new Set([hub.pid, hub.child.pid].filter((p): p is number => typeof p === 'number'))) {
      try { process.kill(pid, 'SIGTERM'); } catch { continue; }
      const deadline = Date.now() + 15_000; // deadline: a hub that ignores SIGTERM is killed, not waited on forever
      while (alive(pid) && Date.now() < deadline) await pause(50);
      if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
    }
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const tokenOf = (hub: Hub): string => readFileSync(join(hub.root, 'control.token'), 'utf8').trim();

export async function cliConnection(hub: Hub, peer: Peer | undefined): Promise<Conn> {
  const conn = await Conn.open(hub.socket);
  const from = conn.lines.length;
  conn.send({ v: 1, hello: 'cli', token: tokenOf(hub), ...(peer ? { peer } : {}) });
  await conn.wait(() => conn.lines.length > from, 60_000); // deadline: the hub answers a cli hello once its peer read ends
  const hello = conn.lines[from];
  if (hello?.role !== 'cli') {
    conn.close();
    throw Error(`BLOCKED: the hub didn't accept the control token's cli hello${peer ? ' naming this process' : ' naming no process'}: ${JSON.stringify(hello)}`);
  }
  return conn;
}

export const paramsOf = (hub: Hub): Record<Method, Line> => ({
  'lease.wait': { kinds: [], command: 'true', cwd: hub.tmp, jobs: 'none' },
  'lease.gpu': { mode: 'shared', what: 'deep-show', cwd: hub.tmp },
  'work.approve': { repo: hub.tmp, scope: 'work through #1 with Claude Code' },
  'start.approve': { repo: hub.tmp, issues: [1], agents: ['claude-code'], at_once: 1, plan_share: 100 },
  'env.up': { worktree: hub.tmp },
  'env.down': { worktree: hub.tmp },
});

export interface Outcome { code: string; reply: Line | undefined }
export async function callSix(hub: Hub, conn: Conn): Promise<Record<Method, Outcome>> {
  const params = paramsOf(hub);
  const outcomes = {} as Record<Method, Outcome>;
  for (const method of SIX) {
    const reply = await conn.call(method, params[method], 60_000); // deadline: each call is answered or refused at once
    const code = reply === undefined ? 'no reply' : typeof reply.error?.code === 'string' ? reply.error.code : 'result' in reply ? 'served' : 'no code';
    outcomes[method] = { code, reply };
  }
  return outcomes;
}

export const codesOf = (outcomes: Record<Method, Outcome>): Record<Method, string> =>
  Object.fromEntries(SIX.map((m) => [m, outcomes[m].code])) as Record<Method, string>;

export const shown = (outcomes: Record<Method, Outcome>): string =>
  SIX.map((m) => `${m}: ${JSON.stringify(outcomes[m].reply).slice(0, 500)}`).join('\n');

export const allRole = (): Record<Method, string> => Object.fromEntries(SIX.map((m) => [m, 'role'])) as Record<Method, string>;
