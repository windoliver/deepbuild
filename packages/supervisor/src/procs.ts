// The process table as the supervisor reads it: `ps` under LC_ALL=C (start times as `ps -o lstart=` prints
// them, as the hub does), a process's run token read back from its environment, and the native helper's scan.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Launch } from './types.js';

/** The native helper (native/helper.c), built beside the package's JavaScript. */
export const HELPER = fileURLToPath(new URL('../dist/helper', import.meta.url));

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const WINDOWS = process.platform === 'win32';
const SHELL_LINES = fileURLToPath(new URL('./shell-lines.mjs', import.meta.url));
const WINDOWS_NEEDS = ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE'];

export const readsShellLines = (argv: readonly string[]): boolean => WINDOWS && argv[0] === '/bin/sh';
export const NODE_OPTIONS_OF_WHAT_THE_SHELL_STARTS = 'DEEP_SHELL_NODE_OPTIONS';
export function withShell(launch: Launch): Launch {
  if (!readsShellLines(launch.argv)) return launch;
  const { NODE_OPTIONS: options, ...env } = launch.env;
  return { ...launch, argv: [process.execPath, '--preserve-symlinks', '--preserve-symlinks-main', SHELL_LINES, ...launch.argv.slice(1)], env: options === undefined ? env : { ...env, [NODE_OPTIONS_OF_WHAT_THE_SHELL_STARTS]: options } };
}

export const whatWindowsNeeds = (): Record<string, string> => (WINDOWS ? Object.fromEntries(WINDOWS_NEEDS.flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]]]))) : {});

export async function sameCommandLine(argv: readonly string[]): Promise<number[]> {
  const listed = await run(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1}' -f $_.ProcessId, $_.CommandLine }"]);
  return listed.split(/\r?\n/).filter((line) => line.slice(line.indexOf(' ') + 1).replaceAll('"', '').trim() === argv.join(' ')).map((line) => Number(line.slice(0, line.indexOf(' '))));
}

export const ownPipe = (pipe: string): Promise<void> => new Promise((done, fail) => {
  execFile(HELPER, ['own-pipe', pipe], { windowsHide: true }, (error, _stdout, stderr) => (error ? fail(Error(stderr.trim() || error.message)) : done()));
});

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      // ps exits 1 when none of the PIDs it was given runs; that is an answer, not a failure.
      if (error && !(file === '/bin/ps' && error.code === 1)) reject(error);
      else resolve(stdout);
    });
  });
}

/** The PIDs that listen on the TCP port, as lsof shows them; a failed lsof rejects, since it proves nothing. */
export const listening = (port: number): Promise<{ pids: number[]; empty: boolean }> => (process.platform === 'win32' ? listeningOnWindows(port) : listeningByLsof(port));
const listeningOnWindows = (port: number): Promise<{ pids: number[]; empty: boolean }> => new Promise((done, fail) => {
  execFile(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'netstat.exe'), ['-ano', '-p', 'TCP'], { windowsHide: true, maxBuffer: 16 << 20 }, (error, stdout) => {
    if (error) return fail(Error(`netstat can't list port ${port}'s listeners: ${error.message}`));
    const pids = String(stdout).split('\n').map((line) => line.trim().split(/\s+/)).filter(([protocol, local, , state]) => protocol === 'TCP' && state === 'LISTENING' && local?.endsWith(`:${port}`)).map((words) => Number(words[4]));
    done({ pids: [...new Set(pids)], empty: pids.length === 0 });
  });
});
const listeningByLsof = (port: number): Promise<{ pids: number[]; empty: boolean }> => new Promise((done, fail) => {
  // Where the system keeps it: Debian and Ubuntu have no /usr/sbin/lsof. -w drops the warning lsof prints on every
  // call about a mount it can't stat (#2584), which would otherwise read as a failure; its errors still print.
  execFile(process.platform === 'darwin' ? '/usr/sbin/lsof' : '/usr/bin/lsof', ['-nP', '-w', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp'], { env: { ...process.env, LC_ALL: 'C' } }, (error, stdout, stderr) => {
    // lsof exits 1 with no output when nothing listens.
    if (error && !((error as { code?: unknown }).code === 1 && stdout.trim() === '' && stderr.trim() === '')) return fail(Error(`lsof can't list port ${port}'s listeners: ${stderr.trim() || error.message}`));
    done({ pids: [...new Set(String(stdout ?? '').split('\n').filter((l) => l.startsWith('p')).map((l) => Number(l.slice(1))))], empty: stdout.trim() === '' });
  });
});

export interface Proc { pid: number; ppid: number; pgid: number; start: string }

/** The OS's liveness observation: permission proves existence, only ESRCH proves absence. */
export function processAlive(pid: number): boolean | undefined {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === 'EPERM' ? true : code === 'ESRCH' ? false : undefined;
  }
}
/** Supervised processes/groups stay live until absence is proven. */
export const alive = (pid: number): boolean => processAlive(pid) !== false;
/** An unreadable process table is unknown, never evidence of an empty group or an idle run. */
const quietPs = (args: string[]): Promise<string | null> => run('/bin/ps', args).then((text) => text.trim() ? text : null, () => null);
/** The live members of a process group, zombies left out; none for a group that is gone. */
export async function groupMembers(pgid: number | undefined): Promise<number[] | null> {
  if (!pgid || !alive(-pgid)) return [];
  const text = await quietPs(['-A', '-o', 'pid=,pgid=,stat=']);
  if (text === null) return null;
  return text.split('\n').map((l) => l.trim().split(/\s+/))
    .filter((f) => f.length === 3 && Number(f[1]) === pgid && !f[2]!.startsWith('Z')).map((f) => Number(f[0]));
}
/** The CPU time a process group has used so far, as `ps` reports it; it changes only while the group works. */
export async function groupCpu(pgid: number): Promise<string | null> {
  const text = await quietPs(['-A', '-o', 'pgid=,cputime=']);
  if (text === null) return null;
  return text.split('\n').map((l) => l.trim().split(/\s+/)).filter((f) => Number(f[0]) === pgid).map((f) => f[1]).join(',');
}
/**
 * A process's start time read before the event loop turns: a child that has already exited is still in the table,
 * since nothing has reaped it yet, where an asynchronous read would find it gone (a run of `true` through bubblewrap).
 */
export function startNow(pid: number): string {
  try {
    if (WINDOWS) return execFileSync(HELPER, ['procs', String(pid)], { encoding: 'utf8', windowsHide: true }).trim().split(/\s+/)[3] ?? '';
    return execFileSync('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}
/** Every process on the machine, or only those given. */
export async function table(pids?: readonly number[]): Promise<Map<number, Proc>> {
  if (pids && !pids.length) return new Map();
  const which = pids ? ['-p', pids.join(',')] : ['-A'];
  const out = WINDOWS ? await run(HELPER, ['procs', ...(pids ?? []).map(String)]) : await run('/bin/ps', [...which, '-o', 'pid=,ppid=,pgid=,lstart=']);
  const procs = new Map<number, Proc>();
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (m) procs.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), pgid: Number(m[3]), start: m[4]! });
  }
  return procs;
}

/** The SHA-256 of the run token in a process's environment: null when it has none, undefined when it can't be read. */
export async function tokenOf(pid: number): Promise<string | null | undefined> {
  if (WINDOWS) return null;
  try {
    if (process.platform === 'linux') {
      // The environment as the kernel keeps it, NUL between variables; `ps` on Linux shows none of it.
      const m = /(?:^|\0)DEEP_RUN_TOKEN=([^\0]+)/.exec(await readFile(`/proc/${pid}/environ`, 'latin1'));
      return m ? sha256(m[1]!) : null;
    }
    const shown = await run('/bin/ps', ['-E', '-ww', '-o', 'command=', '-p', String(pid)]);
    if (!shown.trim()) return undefined;
    const m = / DEEP_RUN_TOKEN=(\S+)/.exec(shown);
    return m ? sha256(m[1]!) : null;
  } catch {
    return undefined;
  }
}

/**
 * The processes each marker's sandbox holds, by marker; `bytes` gets each one's memory (#1409): its physical footprint
 * on macOS, its resident set on Linux; and `cpu` the nanoseconds of CPU each has used, user and system (#3220).
 */
export async function scan(markers: readonly string[], bytes?: Map<number, number>, cpu?: Map<number, number>): Promise<Map<string, number[]>> {
  const found = new Map<string, number[]>();
  if (!markers.length) return found;
  for (const line of (await run(HELPER, ['scan', ...markers])).split('\n')) {
    const [marker, pid, , , memory, ns] = line.split(' ');
    if (!marker || !pid) continue;
    (found.get(marker) ?? found.set(marker, []).get(marker)!).push(Number(pid));
    bytes?.set(Number(pid), Number(memory ?? 0));
    if (ns !== undefined) cpu?.set(Number(pid), Number(ns));
  }
  return found;
}

/**
 * The processes with a file open under `dir` (#1017), its working folder or a file it maps counted too, read off
 * `lsof` for every process this user can see. A read that fails names no process, so the caller can't take it for none.
 */
export function openUnder(dir: string): Promise<{ pid: number; command: string }[]> {
  return new Promise((resolve, reject) => {
    execFile(process.platform === 'darwin' ? '/usr/sbin/lsof' : '/usr/bin/lsof', ['-n', '-P', '-w', '-F', 'pcn'], { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 256 * 1024 * 1024, timeout: 30_000 }, (error, stdout) => {
      // lsof exits 1 when a process it could not read went by; what it read is still the answer, unless it read nothing.
      if (error && !stdout) return reject(error);
      const found = new Map<number, string>();
      let pid = 0;
      let command = '';
      for (const line of stdout.split('\n')) {
        if (line.startsWith('p')) { pid = Number(line.slice(1)); command = ''; }
        else if (line.startsWith('c')) command = line.slice(1);
        else if (line.startsWith('n') && (line.slice(1) === dir || line.slice(1).startsWith(`${dir}/`)) && pid !== process.pid) found.set(pid, command);
      }
      resolve([...found].map(([p, c]) => ({ pid: p, command: c })));
    });
  });
}
