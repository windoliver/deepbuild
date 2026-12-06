import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
export const AC1 = 'AC1 #4281.46b60ad9';
export const MINUTE = 60_000;
const SYSTEM32 = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
const POWERSHELL = join(SYSTEM32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const WAKES = fileURLToPath(new URL('./wakes.ps1', import.meta.url));

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function requireWindows(): void {
  if (process.platform !== 'win32') blocked(`this criterion is Windows' own and this machine runs ${process.platform}; run it on the reference Windows machine (README: How to run)`);
}

const homes = [homedir()];
export const tilde = (text: string): string => homes.reduce((plain, home) => plain.replaceAll(home, '~').replaceAll(home.replaceAll('\\', '/'), '~'), text);

const folders: string[] = [];
function tempFolder(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh4281-')));
  folders.push(dir);
  return dir;
}

let probe: Promise<string> | undefined;
export function probeBinary(): Promise<string> {
  probe ??= new Promise((resolve, reject) => {
    const args = ['build', '--locked', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'frame-probe'];
    const env = { ...process.env, PATH: `${join(homedir(), '.cargo', 'bin')}${delimiter}${process.env.PATH ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const cargo = spawn('cargo', args, { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let said = '';
    cargo.stderr.setEncoding('utf8').on('data', (text: string) => { said = `${said}${text}`.slice(-3000); });
    cargo.on('error', (error) => reject(Error(`BLOCKED: cargo didn't start: ${error.message}`)));
    cargo.on('close', (code) => {
      const built = join(REPO, 'target', 'debug', 'deep-app.exe');
      if (code !== 0 || !existsSync(built)) return reject(Error(`BLOCKED: cargo ${args.join(' ')} failed (exit ${code}), so the frame probe can't run: ${tilde(said)}`));
      const copy = join(tempFolder(), 'deep-app-frame-probe.exe');
      copyFileSync(built, copy);
      resolve(copy);
    });
  });
  return probe;
}

export type Plant = 'vsync_every_refresh' | 'polls_100ms';

export interface Probe { pid: number; send: (line: string) => Promise<Record<string, unknown>>; next: (ms: number) => Promise<Record<string, unknown>>; said: () => string }

const opened: ChildProcess[] = [];
export async function openStillWindow(plant?: Plant): Promise<Probe> {
  const bin = await probeBinary();
  const dir = tempFolder();
  const [home, local, roaming, temp, path] = ['h', 'l', 'a', 't', 'b'].map((name) => { mkdirSync(join(dir, name)); return join(dir, name); }) as [string, string, string, string, string];
  homes.unshift(home);
  const env: NodeJS.ProcessEnv = {
    SystemRoot: process.env.SystemRoot ?? 'C:\\Windows', HOME: home, USERPROFILE: home, HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2),
    LOCALAPPDATA: local, APPDATA: roaming, TEMP: temp, TMP: temp, PATH: path, LANGUAGE: 'en', ...(plant ? { DEEP_FRAME_PLANT: plant } : {}),
  };
  const child = spawn(bin, ['--frame-probe'], { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: false });
  opened.push(child);
  const lines: string[] = [];
  const waiting: ((line: string) => void)[] = [];
  let out = '';
  let err = '';
  child.stdout!.setEncoding('utf8').on('data', (text: string) => {
    out += text;
    for (let at = out.indexOf('\n'); at >= 0; at = out.indexOf('\n')) {
      const line = out.slice(0, at).trim();
      out = out.slice(at + 1);
      if (!line.startsWith('{')) continue;
      const wake = waiting.shift();
      if (wake) wake(line); else lines.push(line);
    }
  });
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { err = `${err}${text}`.slice(-3000); });
  const said = (): string => `stderr ${JSON.stringify(tilde(err))}${child.exitCode === null ? '' : `, exited ${child.exitCode}`}`;
  const next = (ms: number): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
    const ready = lines.shift();
    if (ready !== undefined) return resolve(JSON.parse(ready) as Record<string, unknown>);
    const take = (line: string): void => { clearTimeout(bound); resolve(JSON.parse(line) as Record<string, unknown>); };
    const bound = setTimeout(() => { waiting.splice(waiting.indexOf(take), 1); reject(Error(`no line from the frame probe within ${ms} ms; ${said()}`)); }, ms);
    waiting.push(take);
  });
  const send = (line: string): Promise<Record<string, unknown>> => { child.stdin!.write(`${line}\n`); return next(1_000); };
  const first = await next(MINUTE).catch((error: Error) => blocked(`deep-app --frame-probe printed no ready line within a minute, so the probe the README's Open questions name isn't there: ${error.message}`));
  if (first['frame_probe'] !== 4281 || first['ready'] !== true) blocked(`the frame probe's first line isn't {"frame_probe":4281,"ready":true}: ${JSON.stringify(first)}`);
  return { pid: child.pid!, send, next, said };
}

export const presents = async (p: Probe): Promise<number> => {
  const reply = await p.send('presents');
  if (!Number.isInteger(reply['presents'])) blocked(`the probe's presents reply holds no count: ${JSON.stringify(reply)}`);
  return reply['presents'] as number;
};

export async function settle(p: Probe): Promise<{ quiet: boolean; drawn: number }> {
  const first = await presents(p);
  let last = first;
  let quiet = 0;
  for (const started = Date.now(); quiet < 4 && Date.now() - started < 15_000;) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const now = await presents(p);
    quiet = now === last ? quiet + 1 : 0;
    last = now;
  }
  return { quiet: quiet >= 4, drawn: last - first };
}

export interface Hold { refreshHz: number; seconds: number; frames: number; threads: { tid: number; name: string; wakes: number }[] }
export async function hold(p: Probe, seconds: number): Promise<Hold> {
  const before = await presents(p);
  let read: string;
  try {
    read = execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', WAKES, '-ProcessId', String(p.pid), '-Seconds', String(seconds)], { encoding: 'utf8', windowsHide: true, timeout: MINUTE });
  } catch (error) {
    return blocked(`the thread reader (wakes.ps1) failed: ${tilde(String((error as { stderr?: string }).stderr ?? error))}`);
  }
  const after = await presents(p);
  const counted = JSON.parse(read) as { refresh_hz: number; seconds: number; threads: Hold['threads'] };
  if (!(counted.refresh_hz > 0)) blocked(`no refresh rate for the probe's window: wakes.ps1 found no visible window of process ${p.pid} or its display's mode (${read.trim()})`);
  return { refreshHz: counted.refresh_hz, seconds: counted.seconds, frames: after - before, threads: counted.threads };
}

export const atRefresh = (h: Hold): Hold['threads'] => h.threads.filter((t) => t.wakes >= (h.refreshHz * h.seconds) / 4);

export async function asks(p: Probe, count: number): Promise<{ ms: number[]; undrawn: number }> {
  const ms: number[] = [];
  let undrawn = 0;
  for (let i = 0; i < count; i++) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const before = await presents(p);
    const started = process.hrtime.bigint();
    const reply = await p.send('ask').catch(() => ({ presents: before }));
    const took = Number(process.hrtime.bigint() - started) / 1e6;
    if (!((reply['presents'] as number) > before)) undrawn++;
    else ms.push(took);
  }
  return { ms, undrawn };
}

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)]! : Number.POSITIVE_INFINITY;
};

const startedBy = (pid: number): number[] => {
  const listed = execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${pid}' | ForEach-Object { $_.ProcessId }`], { encoding: 'utf8', windowsHide: true });
  return [...listed.matchAll(/^(\d+)\s*$/gm)].map((found) => Number(found[1]));
};

export async function cleanup(): Promise<void> {
  for (const child of opened.splice(0)) {
    if (child.exitCode !== null || child.pid === undefined) continue;
    const below = startedBy(child.pid);
    child.stdin!.end();
    child.kill();
    for (const pid of below) { try { process.kill(pid); } catch { } }
    await new Promise((resolve) => { if (child.exitCode !== null) resolve(null); else child.once('exit', resolve); });
  }
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}
