import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const NODE = process.execPath;
export const MINUTE = 60_000;
export const SYSTEM32 = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');

export const AC1 = 'AC1 #4155.5e2dcdb6';
export const AC2 = 'AC2 #4155.a99cd2a5';
export const AC3 = 'AC3 #4155.8f76db3c';

export interface Ran { code: number | null; stdout: string; stderr: string }

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function requireWindows(): void {
  if (process.platform !== 'win32') blocked(`this criterion is Windows' own and this machine runs ${process.platform}, where nothing of it can read PASS; run it on the reference Windows machine (README: How to run)`);
}

const homes = [homedir()];
export const tilde = (text: string): string => homes.reduce((plain, home) => plain.replaceAll(home, '~').replaceAll(home.replaceAll('\\', '/'), '~'), text);
export const shown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(tilde(r.stdout).slice(-1500))}, stderr ${JSON.stringify(tilde(r.stderr).slice(-2500))}`;

const folders: string[] = [];
export function tempFolder(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh4155-')));
  folders.push(dir);
  return dir;
}

export interface Home { dir: string; home: string; root: string; env: Record<string, string> }
export function freshHome(): Home {
  const dir = tempFolder();
  const [home, local, roaming, temp, bin] = ['h', 'l', 'a', 't', 'b'].map((name) => { mkdirSync(join(dir, name)); return join(dir, name); }) as [string, string, string, string, string];
  homes.unshift(home);
  const env = {
    SystemRoot: process.env.SystemRoot ?? 'C:\\Windows', HOME: home, USERPROFILE: home, HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2),
    LOCALAPPDATA: local, APPDATA: roaming, TEMP: temp, TMP: temp, PATH: bin,
  };
  return { dir, home, root: join(local, 'DeepBuild'), env };
}

interface Proc { parent: number; start: bigint }
interface Child { process: ChildProcess; from: number; to?: number }
const spawned: Child[] = [];
const millis = (start: bigint): number => Number(start / 10_000n) - 11_644_473_600_000;
function processes(): Map<number, Proc> {
  const all = new Map<number, Proc>();
  if (process.platform !== 'win32') return all;
  const each = "Get-CimInstance Win32_Process | ForEach-Object { if ($_.CreationDate) { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, $_.CreationDate.ToFileTimeUtc() } }";
  const listed = execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', each], { encoding: 'utf8', windowsHide: true });
  for (const found of listed.matchAll(/^(\d+) (\d+) (\d+)\s*$/gm)) all.set(Number(found[1]), { parent: Number(found[2]), start: BigInt(found[3]!) });
  return all;
}
const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};
const stopped = (pid: number): boolean => {
  try { process.kill(pid); return true; } catch { return false; }
};
export function until(done: () => boolean, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const bound = setTimeout(() => { clearInterval(look); resolve(done()); }, ms);
    const look = setInterval(() => { if (done()) { clearTimeout(bound); clearInterval(look); resolve(true); } }, 50);
  });
}

export interface Options { cwd: string; env: NodeJS.ProcessEnv; verbatim?: boolean }
export function start(command: string, args: readonly string[], o: Options): ChildProcess {
  const entry: Child = { process: spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, windowsVerbatimArguments: o.verbatim ?? false }), from: Date.now() };
  spawned.push(entry);
  entry.process.once('exit', () => { entry.to = Date.now(); });
  return entry.process;
}
export function run(command: string, args: readonly string[], o: Options & { ms: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = start(command, args, o);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (text: string) => { stdout = `${stdout}${text}`.slice(-200_000); });
    child.stderr!.setEncoding('utf8').on('data', (text: string) => { stderr = `${stderr}${text}`.slice(-200_000); });
    const bound = setTimeout(() => { stderr += `\n[stopped at its bound of ${o.ms} ms]`; child.kill(); }, o.ms);
    child.on('error', (error) => { clearTimeout(bound); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(bound); resolve({ code, stdout, stderr }); });
  });
}
export async function stopOwned(): Promise<void> {
  if (!spawned.length) return;
  const now = processes();
  const ours = new Map<number, bigint>();
  for (const child of spawned) {
    const pid = child.process.pid;
    if (pid === undefined) continue;
    const running = child.to === undefined ? now.get(pid) : undefined;
    if (running) ours.set(pid, running.start);
    for (const [left, found] of now) if (child.to !== undefined && found.parent === pid && millis(found.start) >= child.from && millis(found.start) <= child.to) ours.set(left, found.start);
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, found] of now) {
      const parent = ours.get(found.parent);
      if (pid !== process.pid && !ours.has(pid) && parent !== undefined && found.start >= parent) { ours.set(pid, found.start); grew = true; }
    }
  }
  for (const child of spawned) if (child.to === undefined) child.process.kill();
  const left = [...ours.keys()].filter(stopped);
  await until(() => !left.some(alive) && spawned.every((child) => child.to !== undefined || child.process.pid === undefined), 20_000);
  spawned.length = 0;
}
export async function cleanup(): Promise<void> {
  await stopOwned();
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}

export const POWERSHELL = join(SYSTEM32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
export const buildEnv = (): NodeJS.ProcessEnv => ({
  ...process.env, PATH: `${join(homedir(), '.cargo', 'bin')}${delimiter}${process.env.PATH ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0',
});

let building: Promise<unknown> = Promise.resolve();
const binaries = new Map<string, Promise<string>>();
export function cargoBinary(name: string, args: readonly string[], as: string): Promise<string> {
  const kept = binaries.get(as);
  if (kept) return kept;
  const made = building.then(async () => {
    const r = await run('cargo', ['build', '--locked', ...args], { cwd: REPO, env: buildEnv(), ms: 90 * MINUTE });
    const built = join(REPO, 'target', 'debug', `${name}.exe`);
    if (r.code !== 0 || !existsSync(built)) blocked(`cargo build --locked ${args.join(' ')} failed, so ${name} can't run here: ${shown(r)}`);
    const copy = join(tempFolder(), `${as}.exe`);
    copyFileSync(built, copy);
    return copy;
  });
  building = made.catch(() => undefined);
  binaries.set(as, made);
  return made;
}
