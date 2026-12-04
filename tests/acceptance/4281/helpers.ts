import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const MINUTE = 60_000;
export const SETTLE_MS = 1500;
const PROBE = fileURLToPath(new URL('./probe/Cargo.toml', import.meta.url));
const POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

export const AC1 = 'AC1 #4281.46b60ad9';
export const AC2 = 'AC2 #4281.f9bbad49';
export const AC3 = 'AC3 #4281.f672aba5';
export const AC4 = 'AC4 #4281.438d81ba';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const tilde = (text: string): string => text.replaceAll(homedir(), '~').replaceAll(homedir().replaceAll('\\', '/'), '~');
export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export function requireWindows(): void {
  if (process.platform !== 'win32') blocked(`this criterion is Windows' own and this machine runs ${process.platform}; run it on the reference Windows machine (README: How to run)`);
}

const folders: string[] = [];
const children: ChildProcess[] = [];
export async function cleanup(): Promise<void> {
  for (const child of children.splice(0)) if (child.exitCode === null && child.signalCode === null) child.kill();
  await sleep(500);
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}

let built: Promise<string> | undefined;
export function probeBinary(): Promise<string> {
  built ??= new Promise((resolve, reject) => {
    const env = { ...process.env, PATH: `${join(homedir(), '.cargo', 'bin')}${delimiter}${process.env.PATH ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TARGET_DIR: join(REPO, 'target', 'acceptance-4281') };
    const cargo = spawn('cargo', ['build', '--locked', '--manifest-path', PROBE, '--bin', 'dh4281-probe'], { cwd: REPO, env, windowsHide: true });
    let said = '';
    cargo.stdout.setEncoding('utf8').on('data', (text: string) => { said = `${said}${text}`.slice(-4000); });
    cargo.stderr.setEncoding('utf8').on('data', (text: string) => { said = `${said}${text}`.slice(-4000); });
    cargo.on('error', (error) => reject(Error(`BLOCKED: cargo could not start: ${error.message}`)));
    cargo.on('close', (code) => {
      const exe = join(REPO, 'target', 'acceptance-4281', 'debug', 'dh4281-probe.exe');
      if (code !== 0 || !existsSync(exe)) return reject(Error(`BLOCKED: cargo build of the probe (tests/acceptance/4281/probe, gpui-pre-windows with test-faults) failed, so no window can be opened: ${tilde(said)}`));
      const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh4281-')));
      folders.push(dir);
      copyFileSync(exe, join(dir, 'dh4281-probe.exe'));
      resolve(join(dir, 'dh4281-probe.exe'));
    });
  });
  return built;
}

export interface Drawn { frame: number; color: string; at_ms: number; width: number; height: number; scale: number }
export interface Counts { device_recoveries: number; failed_resizes: number; at_ms: number }
type Event = { drawn?: Drawn; asked?: { color: string; at_ms: number }; counts?: Counts; opened?: { pid: number }; removed?: { at_ms: number }; resized?: { at_ms: number } };

export class Window {
  readonly events: Event[] = [];
  private said = '';
  private readonly child: ChildProcess;
  private constructor(child: ChildProcess) {
    this.child = child;
    let rest = '';
    child.stdout!.setEncoding('utf8').on('data', (text: string) => {
      rest += text;
      const lines = rest.split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) {
        try { this.events.push(JSON.parse(line) as Event); } catch { this.said += `${line}\n`; }
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (text: string) => { this.said = `${this.said}${text}`.slice(-3000); });
  }

  static async open(plant?: string): Promise<Window> {
    requireWindows();
    const exe = await probeBinary();
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.DEEP_4281_PLANT;
    if (plant) env.DEEP_4281_PLANT = plant;
    const child = spawn(exe, [], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: false });
    children.push(child);
    const window = new Window(child);
    if (!(await window.until((e) => e.drawn !== undefined, 20_000))) blocked(`the probe's window never drew its first frame: ${window.output()}`);
    await sleep(SETTLE_MS);
    return window;
  }

  get pid(): number { return this.child.pid!; }
  output(): string { return tilde(`exit ${this.child.exitCode}, stderr ${JSON.stringify(this.said.slice(-2000))}, events ${JSON.stringify(this.events.slice(-8))}`); }
  send(line: string): void { this.child.stdin!.write(`${line}\n`); }
  drawn(): Drawn[] { return this.events.flatMap((e) => (e.drawn ? [e.drawn] : [])); }

  async until(found: (e: Event) => boolean, ms: number, from = 0): Promise<Event | undefined> {
    const bound = Date.now() + ms;
    for (;;) {
      const hit = this.events.slice(from).find(found);
      if (hit || Date.now() > bound || this.child.exitCode !== null) return hit;
      await sleep(20);
    }
  }

  async counts(): Promise<Counts | undefined> {
    const from = this.events.length;
    this.send('counts');
    return (await this.until((e) => e.counts !== undefined, 5000, from))?.counts;
  }

  async ask(color: string, words = 'ask'): Promise<{ asked: number | undefined; drawn: Drawn | undefined }> {
    const from = this.events.length;
    this.send(`${words} ${color}`);
    const asked = (await this.until((e) => e.asked !== undefined, 5000, from))?.asked?.at_ms;
    const drawn = (await this.until((e) => e.drawn?.color === color.slice(0, 6), 2000, from))?.drawn;
    return { asked, drawn };
  }
}

function powershell(script: string): string {
  return execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
}

export function refreshHz(): number {
  const hz = powershell('(Get-CimInstance Win32_VideoController | Where-Object { $_.CurrentRefreshRate -gt 1 } | Measure-Object -Property CurrentRefreshRate -Maximum).Maximum').trim();
  return Number(hz) > 1 ? Number(hz) : blocked(`no display reports a refresh rate (Win32_VideoController: ${JSON.stringify(hz)})`);
}

export function contextSwitches(pid: number): Map<number, number> {
  const listed = powershell(`Get-CimInstance Win32_PerfRawData_PerfProc_Thread -Filter "IDProcess=${pid}" | ForEach-Object { '{0} {1}' -f $_.IDThread, $_.ContextSwitchesPersec }`);
  const threads = new Map<number, number>();
  for (const [, id, count] of listed.matchAll(/^(\d+) (\d+)\s*$/gm)) threads.set(Number(id), Number(count));
  return threads.size ? threads : blocked(`no thread of process ${pid} is listed in Win32_PerfRawData_PerfProc_Thread`);
}

const SCREEN = `
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public struct R { public int L, T, Rt, B; } public struct P { public int X, Y; }
public static class U {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref P p);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
}
'@
[void][U]::SetProcessDPIAware()
$h = (Get-Process -Id PID).MainWindowHandle
[void][U]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x13)
$r = New-Object R; [void][U]::GetClientRect($h, [ref]$r)
$o = New-Object P; [void][U]::ClientToScreen($h, [ref]$o)
$b = New-Object System.Drawing.Bitmap 1, 1
$g = [System.Drawing.Graphics]::FromImage($b)
$x = $o.X + XX; $y = $o.Y + YY
$g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size 1, 1))
$c = $b.GetPixel(0, 0)
'{0:x2}{1:x2}{2:x2} {3} {4}' -f $c.R, $c.G, $c.B, $r.Rt, $r.B
`;

export interface Seen { color: string; clientWidth: number; clientHeight: number }
export function screenAt(pid: number, x: number, y: number): Seen {
  const out = powershell(SCREEN.replace('PID', String(pid)).replace('XX', String(Math.round(x))).replace('YY', String(Math.round(y)))).trim();
  const got = /^([0-9a-f]{6}) (\d+) (\d+)$/.exec(out.split('\n').pop()!.trim());
  return got ? { color: got[1]!, clientWidth: Number(got[2]), clientHeight: Number(got[3]) } : blocked(`the screen under the probe's window could not be read: ${tilde(out)}`);
}

export function near(a: string, b: string): boolean {
  return [0, 2, 4].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 2);
}
