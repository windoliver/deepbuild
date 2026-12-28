import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

export const repo = fileURLToPath(new URL('../../../', import.meta.url));
const SEED = fileURLToPath(new URL('./seed-history.mjs', import.meta.url));
const SESSION = '6f1c2b9e-1111-4222-8333-444455556666';
const SETTLE_MS = 60_000;
const WINDOW_MS = 7_500;
const WINDOWS = 4;
const REPLY_WITHIN_MS = 5_000;
const STOP_WITHIN_MS = 10_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const made: string[] = [];
const scratch = (name: string) => {
  const folder = mkdtempSync(join(tmpdir(), `deep-16-budgets-${name}-`));
  made.push(folder);
  return folder;
};
const LOGIN_SERVICE_FLAGS = ['--memory-reducer-gc-count=0', '--no-incremental-marking', '--expose-gc'];
const run = (command: string, args: string[], cwd: string, timeout = 120_000) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe', maxBuffer: 256 * 2 ** 20, timeout, killSignal: 'SIGKILL' });

export function removeScratch(): void {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
}

export function mergeBaseBuilt(): string {
  const commit = run('git', ['merge-base', 'HEAD', 'origin/main'], repo).trim();
  const root = scratch('base');
  run('bash', ['-c', 'set -o pipefail; git archive "$1" | tar -xf - -C "$2"', 'bash', commit, root], repo, 30 * 60_000);
  run('npm', ['ci', '--no-audit', '--no-fund'], root, 30 * 60_000);
  run('npm', ['run', 'build', '--workspaces'], root, 30 * 60_000);
  return root;
}

function emptyHome(): string {
  const home = scratch('home');
  mkdirSync(join(home, 'work'));
  return home;
}

export function historyHome(root: string): string {
  const home = emptyHome();
  mkdirSync(join(home, '.deepbuild'), { mode: 0o700 });
  run(process.execPath, [SEED, join(root, 'packages', 'record', 'dist', 'index.js'), join(home, '.deepbuild', 'ledger.db')], root, 30 * 60_000);
  return home;
}

function copyOfHome(home: string): string {
  const copy = scratch('home');
  cpSync(home, copy, { recursive: true });
  return copy;
}

function hookRequest(home: string, i: number): object {
  const payload = { session_id: SESSION, transcript_path: join(home, '.claude', 'projects', 'work', `${SESSION}.jsonl`), cwd: join(home, 'work'), hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: `ls src/${i}` }, tool_use_id: `call_${i}` };
  return { v: 1, agent: 'claude-code', event: 'PreToolUse', seq: `${BigInt(Date.now()) * 1_000_000n + BigInt(i)}`, id: `01K74FKZVK8Q2X5R7M${String(i).padStart(8, '0')}`, pid: process.pid, ppid: process.ppid, matched: [], payload };
}

function hookRoundTripMs(socket: string, request: object): Promise<number> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    const heard: string[] = [];
    let buffer = '', sent = 0;
    sock.setEncoding('utf8');
    sock.setTimeout(REPLY_WITHIN_MS, () => {
      sock.destroy();
      reject(Error(`the hub sent no reply within ${REPLY_WITHIN_MS} ms`));
    });
    sock.on('error', reject);
    sock.on('close', () => reject(Error(`the hub closed the connection before its reply, after the lines ${heard.length ? heard.join(' ') : '(none)'}`)));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        heard.push(buffer.slice(0, at));
        const line = JSON.parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (line.hello) {
          sent = performance.now();
          sock.write(`${JSON.stringify(request)}\n`);
        } else if ('exit' in line) {
          const ms = performance.now() - sent;
          sock.destroy();
          if (line.exit === 0) resolve(ms);
          else reject(Error(`the hub answered a hook request with exit ${line.exit}: ${JSON.stringify(line)}`));
        } else if ('error' in line) {
          sock.destroy();
          reject(Error(`the hub refused a hook request: ${JSON.stringify(line.error)}`));
        }
      }
    });
  });
}

type Hub = { hub: ChildProcess; socket: string; coldMs: number; told: (error: unknown) => Error };

const tail = (text: string) => (text.length > 8_000 ? `…${text.slice(-8_000)}` : text) || '(nothing)';

async function startHub(root: string, home: string): Promise<Hub> {
  const socket = join(home, '.deepbuild', 'hub.sock');
  const t0 = performance.now();
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, TMPDIR: tmpdir(), MallocSpaceEfficient: '1' };
  const hub = spawn(process.execPath, [...LOGIN_SERVICE_FLAGS, join(root, 'packages', 'cli', 'dist', 'main.js'), 'hub', 'run'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  hub.stderr!.setEncoding('utf8').on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-64_000); });
  const log = join(home, '.deepbuild', 'logs', 'hub.log');
  const told = (error: unknown) => Error(`${(error as Error).message}; deep hub run in ${root} on ${home} ${hub.exitCode !== null || hub.signalCode !== null ? `exited ${hub.exitCode ?? hub.signalCode}` : 'was running'}; its stderr: ${tail(stderr)}; its hub.log: ${tail(existsSync(log) ? readFileSync(log, 'utf8') : '')}`);
  try {
    for (;;) {
      if (hub.exitCode !== null || hub.signalCode !== null) throw Error('the hub exited before answering a hook');
      try {
        await hookRoundTripMs(socket, hookRequest(home, 0));
        return { hub, socket, coldMs: performance.now() - t0, told };
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'ENOENT' && code !== 'ECONNREFUSED') throw error;
        if (performance.now() - t0 > 10_000) throw Error('the hub answered no hook within 10 s');
        await sleep(1);
      }
    }
  } catch (error) {
    await stopHub(hub).catch(() => undefined);
    throw told(error);
  }
}

async function stopHub(hub: ChildProcess): Promise<void> {
  if (hub.exitCode !== null || hub.signalCode !== null) return;
  const exited = new Promise((resolve) => hub.once('exit', resolve));
  hub.kill('SIGTERM');
  const stopped = await Promise.race([exited.then(() => true), sleep(STOP_WITHIN_MS).then(() => false)]);
  if (stopped) return;
  hub.kill('SIGKILL');
  await exited;
  throw Error(`the hub ${hub.pid} did not stop within ${STOP_WITHIN_MS / 1000} s of SIGTERM, so it was killed`);
}

async function withHub<T>(started: Hub, use: (started: Hub) => Promise<T>): Promise<T> {
  let used: T;
  try {
    used = await use(started);
  } catch (error) {
    await stopHub(started.hub).catch(() => undefined);
    throw started.told(error);
  }
  try {
    await stopHub(started.hub);
  } catch (error) {
    throw started.told(error);
  }
  return used;
}

function treeOf(pid: number): number[] {
  const rows = run('ps', ['-A', '-o', 'pid=,ppid='], repo).trim().split('\n').map((row) => row.trim().split(/\s+/).map(Number));
  const found = [pid];
  for (let i = 0; i < found.length; i++) for (const [child, parent] of rows) if (parent === found[i] && child !== undefined) found.push(child);
  return found;
}

function treeReading(pid: number): { cpuMs: Map<number, number>; residentBytes: number } {
  const listed = spawnSync('ps', ['-o', 'pid=,time=,rss=', '-p', treeOf(pid).join(',')], { encoding: 'utf8' });
  const rows = listed.stdout.trim().split('\n').filter(Boolean).map((row) => row.trim().split(/\s+/));
  if (!rows.some(([each]) => Number(each) === pid)) throw Error(`ps read no row for the hub ${pid}: ${listed.stderr}`);
  const cpuMs = new Map<number, number>();
  let residentBytes = 0;
  for (const [each, time = '0', rss = '0'] of rows) {
    cpuMs.set(Number(each), time.split(':').map(Number).reduce((sum, part) => sum * 60 + part, 0) * 1000);
    residentBytes += Number(rss) * 1024;
  }
  return { cpuMs, residentBytes };
}

const cpuSince = (before: Map<number, number>, after: Map<number, number>) => [...after].reduce((sum, [pid, ms]) => sum + ms - (before.get(pid) ?? 0), 0);

export async function startRun(root: string): Promise<{ coldMs: number; p50Ms: number; p95Ms: number; idle: number | null }> {
  const home = emptyHome();
  const mark = idleMark();
  return withHub(await startHub(root, home), async ({ socket, coldMs }) => {
    for (let i = 1; i <= 20; i++) await hookRoundTripMs(socket, hookRequest(home, i));
    const samples: number[] = [];
    for (let i = 21; i <= 1020; i++) samples.push(await hookRoundTripMs(socket, hookRequest(home, i)));
    samples.sort((a, b) => a - b);
    return { coldMs, p50Ms: samples[499]!, p95Ms: samples[949]!, idle: idleSince(mark) };
  });
}

export async function idleRun(root: string, history: string): Promise<{ cpuPercent: number; residentBytes: number; windows: { cpuMs: number; residentBytes: number }[]; idle: number | null }> {
  return withHub(await startHub(root, copyOfHome(history)), async ({ hub }) => {
    await sleep(SETTLE_MS);
    const pid = hub.pid!;
    const mark = idleMark();
    let last = treeReading(pid);
    const windows = [];
    for (let k = 0; k < WINDOWS; k++) {
      await sleep(WINDOW_MS);
      const now = treeReading(pid);
      windows.push({ cpuMs: cpuSince(last.cpuMs, now.cpuMs), residentBytes: now.residentBytes });
      last = now;
    }
    const cpuMs = windows.reduce((sum, window) => sum + window.cpuMs, 0);
    return { cpuPercent: (cpuMs / (WINDOWS * WINDOW_MS)) * 100, residentBytes: Math.max(...windows.map((window) => window.residentBytes)), windows, idle: idleSince(mark) };
  });
}

export function percentiles(values: number[]): { p50: number; p95: number } {
  const sorted = [...values].sort((a, b) => a - b);
  return { p50: sorted[Math.floor(sorted.length * 0.5)]!, p95: sorted[Math.floor(sorted.length * 0.95)]! };
}
