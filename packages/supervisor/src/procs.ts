import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Launch } from './types.js';

export const HELPER = fileURLToPath(new URL('../dist/helper', import.meta.url));

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const WINDOWS = process.platform === 'win32';
const SHELL_LINES = fileURLToPath(new URL('./shell-lines.mjs', import.meta.url));
const WINDOWS_NEEDS = ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE'];

export const readsShellLines = (argv: readonly string[]): boolean => WINDOWS && argv[0] === '/bin/sh';
const NODE_OPTIONS_OF_WHAT_THE_SHELL_STARTS = 'DEEP_SHELL_NODE_OPTIONS';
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

function helped(args: string[], input?: string): void {
  try {
    execFileSync(HELPER, args, { windowsHide: true, encoding: 'utf8', stdio: ['pipe', 'ignore', 'pipe'], ...(input === undefined ? {} : { input }) });
  } catch (error) {
    throw Error(String((error as { stderr?: unknown }).stderr ?? '').trim() || (error instanceof Error ? error.message : String(error)));
  }
}

export const keepRunsAsYouOut = (pid: number): void => helped(['keep-out', String(pid)]);

export const writeKeptFromRunsAsYou = (file: string, text: string): void => helped(['write-kept', file], text);

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
  });
}

interface PendingCall {
  resolve: (lines: string[]) => void;
  reject: (error: Error) => void;
}

interface RefHandle {
  ref?: () => void;
  unref?: () => void;
}

interface HelperClient {
  child: ChildProcess;
  ask(line: string): Promise<string[]>;
}

let helperClient: HelperClient | undefined;

function startHelperClient(): HelperClient {
  const child = spawn(HELPER, ['serve'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  const stdin = child.stdin!;
  const stdout = child.stdout!;
  child.unref();
  (stdin as unknown as RefHandle).unref?.();
  (stdout as unknown as RefHandle).unref?.();
  const pending: PendingCall[] = [];
  let buffer = '';
  let expectedLines: number | null = null;
  let collected: string[] = [];
  let dead: Error | undefined;

  const updateRef = () => {
    const handle = stdout as unknown as RefHandle;
    if (pending.length > 0 && !dead) handle.ref?.();
    else handle.unref?.();
  };

  const failAll = (reason: Error) => {
    if (!dead) dead = reason;
    if (helperClient?.child === child) helperClient = undefined;
    for (const item of pending.splice(0)) item.reject(reason);
    updateRef();
  };

  const drain = () => {
    for (;;) {
      const nl = buffer.indexOf('\n');
      if (nl < 0) break;
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      if (expectedLines === null) {
        if (line.startsWith('OK ')) {
          const count = Number(line.slice(3));
          if (!Number.isInteger(count) || count < 0) {
            failAll(Error(`malformed helper response: ${line}`));
            return;
          }
          if (count === 0) {
            pending.shift()?.resolve([]);
            updateRef();
          } else {
            expectedLines = count;
            collected = [];
          }
        } else if (line.startsWith('ERR ')) {
          pending.shift()?.reject(Error(line.slice(4)));
          updateRef();
        } else {
          failAll(Error(`unexpected helper line: ${line}`));
          return;
        }
      } else {
        collected.push(line);
        if (collected.length === expectedLines) {
          const result = collected;
          expectedLines = null;
          collected = [];
          pending.shift()?.resolve(result);
          updateRef();
        }
      }
    }
  };

  stdout.setEncoding('utf8').on('data', (chunk: string) => {
    buffer += chunk;
    drain();
  });
  stdin.on('error', (err) => failAll(err instanceof Error ? err : Error(String(err))));
  child.on('error', (err) => failAll(err instanceof Error ? err : Error(String(err))));
  child.on('close', (code, signal) => failAll(Error(`supervisor helper closed (${code ?? signal ?? 'eof'})`)));

  return {
    child,
    ask(line: string): Promise<string[]> {
      if (dead) return Promise.reject(dead);
      return new Promise<string[]>((resolve, reject) => {
        pending.push({ resolve, reject });
        updateRef();
        stdin.write(`${line}\n`);
      });
    },
  };
}

function askHelper(line: string): Promise<string[]> {
  helperClient ??= startHelperClient();
  return helperClient.ask(line);
}

export const listening = (port: number): Promise<{ pids: number[]; empty: boolean }> => (WINDOWS ? listeningOnWindows(port) : listeningByHelper(port));
const listeningOnWindows = (port: number): Promise<{ pids: number[]; empty: boolean }> => new Promise((done, fail) => {
  execFile(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'netstat.exe'), ['-ano', '-p', 'TCP'], { windowsHide: true, maxBuffer: 16 << 20 }, (error, stdout) => {
    if (error) return fail(Error(`netstat can't list port ${port}'s listeners: ${error.message}`));
    const pids = String(stdout).split('\n').map((line) => line.trim().split(/\s+/)).filter(([protocol, local, , state]) => protocol === 'TCP' && state === 'LISTENING' && local?.endsWith(`:${port}`)).map((words) => Number(words[4]));
    done({ pids: [...new Set(pids)], empty: pids.length === 0 });
  });
});
async function listeningByHelper(port: number): Promise<{ pids: number[]; empty: boolean }> {
  const [line = ''] = await askHelper(`listening ${port}`);
  const pids = line ? line.split(' ').map(Number) : [];
  return { pids, empty: pids.length === 0 };
}

export interface Proc { pid: number; ppid: number; pgid: number; start: string }

export function processAlive(pid: number): boolean | undefined {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === 'EPERM' ? true : code === 'ESRCH' ? false : undefined;
  }
}
export const alive = (pid: number): boolean => processAlive(pid) !== false;

export async function workingFolders(procs: readonly { pid: number; start: string }[]): Promise<Map<number, string | null>> {
  const found = new Map<number, string | null>();
  if (process.platform !== 'linux' && process.platform !== 'darwin') return found;
  const now = await table(procs.map((p) => p.pid)).catch(() => new Map<number, Proc>());
  const same = procs.filter((p) => p.start !== '' && now.get(p.pid)?.start === p.start).map((p) => p.pid);
  if (!same.length) return found;
  if (process.platform === 'linux') {
    for (const pid of same) found.set(pid, await readlink(`/proc/${pid}/cwd`).catch(() => null));
    return found;
  }
  const listed = await new Promise<string>((done) => {
    execFile('/usr/sbin/lsof', ['-w', '-a', '-p', same.join(','), '-d', 'cwd', '-Fpn'], { timeout: 3000, killSignal: 'SIGKILL', env: { ...process.env, LC_ALL: 'C' } }, (error, stdout) => done(error?.killed || error?.signal ? '' : String(stdout ?? '')));
  });
  for (const p of same) found.set(p, null);
  let pid = -1;
  for (const line of listed.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n/') && same.includes(pid)) found.set(pid, line.slice(1));
  }
  return found;
}

export async function groupMembers(pgid: number | undefined): Promise<number[] | null> {
  if (!pgid || !alive(-pgid)) return [];
  if (WINDOWS) return null;
  try {
    const [line = ''] = await askHelper(`members ${pgid}`);
    return line ? line.split(' ').map(Number) : [];
  } catch {
    return null;
  }
}

export async function groupCpu(pgid: number): Promise<string | null> {
  if (WINDOWS) return null;
  try {
    const [line = ''] = await askHelper(`cpu ${pgid}`);
    return line;
  } catch {
    return null;
  }
}

export async function spentBy(pids: readonly number[]): Promise<number | undefined> {
  if (WINDOWS) return undefined;
  return askHelper(`spent ${pids.join(' ')}`).then(([ns]) => Number(ns) / 1e6, () => undefined);
}

export function startNow(pid: number): string {
  try {
    if (WINDOWS) return execFileSync(HELPER, ['procs', String(pid)], { encoding: 'utf8', windowsHide: true }).trim().split(/\s+/)[3] ?? '';
    return execFileSync(HELPER, ['start', String(pid)], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

export async function table(pids?: readonly number[]): Promise<Map<number, Proc>> {
  if (pids && !pids.length) return new Map();
  if (WINDOWS) {
    const out = await run(HELPER, ['procs', ...(pids ?? []).map(String)]);
    const procs = new Map<number, Proc>();
    for (const line of out.split('\n')) {
      const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
      if (m) procs.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), pgid: Number(m[3]), start: m[4]! });
    }
    return procs;
  }
  const lines = await askHelper(pids ? `table ${pids.join(' ')}` : 'table');
  const procs = new Map<number, Proc>();
  for (const line of lines) {
    const [pidStr, ppidStr, pgidStr, start] = line.split('\t');
    if (pidStr && ppidStr && pgidStr && start !== undefined) {
      procs.set(Number(pidStr), { pid: Number(pidStr), ppid: Number(ppidStr), pgid: Number(pgidStr), start });
    }
  }
  return procs;
}

export async function tokenOf(pid: number): Promise<string | null | undefined> {
  if (WINDOWS) return null;
  try {
    const [line = 'U'] = await askHelper(`token ${pid}`);
    if (line.startsWith('P ')) return line.slice(2);
    if (line === 'N') return null;
    return undefined;
  } catch {
    return undefined;
  }
}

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

export async function openUnder(dir: string): Promise<{ pid: number; command: string }[]> {
  if (WINDOWS) return [];
  const hex = Buffer.from(dir, 'utf8').toString('hex');
  const lines = await askHelper(`open ${process.pid} ${hex}`);
  return lines.flatMap((line) => {
    const tab = line.indexOf('\t');
    if (tab < 0) return [];
    const pid = Number(line.slice(0, tab));
    return Number.isInteger(pid) && pid !== process.pid ? [{ pid, command: line.slice(tab + 1) }] : [];
  });
}

export async function memoryPressure(): Promise<'normal' | 'warn' | 'critical'> {
  if (WINDOWS) return 'normal';
  const [line = 'normal'] = await askHelper('pressure');
  return line === 'critical' || line === 'warn' ? line : 'normal';
}

export async function availableMemoryMb(): Promise<number | undefined> {
  if (WINDOWS) return undefined;
  const lines = await askHelper('available');
  if (!lines.length) return undefined;
  const mb = Number(lines[0]);
  return Number.isFinite(mb) && mb >= 0 ? mb : undefined;
}

export function mkfifo(path: string, mode = 0o600): void {
  execFileSync(HELPER, ['mkfifo', mode.toString(8), path]);
}

const hexOf = (value: string): string => Buffer.from(value, 'utf8').toString('hex');
const optHexOf = (value: string | undefined): string => (value === undefined ? '-' : hexOf(value));

export async function keychainGet(service: string, account?: string, keychain?: string): Promise<string | undefined> {
  const [line = 'N'] = await askHelper(`kc-get ${hexOf(service)} ${optHexOf(account)} ${optHexOf(keychain)}`);
  if (line === 'N') return undefined;
  if (line.startsWith('V ')) return Buffer.from(line.slice(2), 'hex').toString('utf8');
  return undefined;
}

export async function keychainSet(service: string, account: string, value: string, keychain?: string): Promise<void> {
  await askHelper(`kc-set ${hexOf(service)} ${hexOf(account)} ${hexOf(value)} ${optHexOf(keychain)}`);
}

export async function keychainDelete(service: string, account: string, keychain?: string): Promise<void> {
  await askHelper(`kc-del ${hexOf(service)} ${hexOf(account)} ${optHexOf(keychain)}`);
}

export async function secretServiceGet(service: string, account: string): Promise<string | undefined> {
  const [line = 'N'] = await askHelper(`ss-get ${hexOf(service)} ${hexOf(account)}`);
  return line.startsWith('V ') ? Buffer.from(line.slice(2), 'hex').toString('utf8') : undefined;
}

export async function secretServiceSet(service: string, account: string, label: string, value: string): Promise<void> {
  await askHelper(`ss-set ${hexOf(service)} ${hexOf(account)} ${hexOf(label)} ${hexOf(value)}`);
}

export async function secretServiceDelete(service: string, account: string): Promise<void> {
  await askHelper(`ss-del ${hexOf(service)} ${hexOf(account)}`);
}

export async function credentialManagerGet(service: string, account: string): Promise<string | undefined> {
  const [line = 'N'] = await askHelper(`cm-get ${hexOf(service)} ${hexOf(account)}`);
  return line.startsWith('V ') ? Buffer.from(line.slice(2), 'hex').toString('utf8') : undefined;
}

export async function credentialManagerSet(service: string, account: string, value: string): Promise<void> {
  await askHelper(`cm-set ${hexOf(service)} ${hexOf(account)} ${hexOf(value)}`);
}

export async function credentialManagerDelete(service: string, account: string): Promise<void> {
  await askHelper(`cm-del ${hexOf(service)} ${hexOf(account)}`);
}
