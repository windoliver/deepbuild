import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SUITE = fileURLToPath(new URL('./', import.meta.url));
const BIN = join(tmpdir(), `da1454-ac4-bin-${userInfo().uid}`);
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const LAUNCH_MS = 180_000;

export async function until(holds: () => Promise<boolean>, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!(await holds())) {
    if (Date.now() > deadline) return false;
    await new Promise((done) => setTimeout(done, 250)); // deadline: the poll ends once holds() is true or ms have passed
  }
  return true;
}
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
const sha256File = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

const exec = (cmd: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> => new Promise((done, fail) => {
  execFile(cmd, args, { env: env ?? process.env, cwd: REPO, maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000 }, (error, stdout, stderr) => {
    if (error) fail(Error(`${cmd} ${args.join(' ')}: ${error.message}; ${stderr.slice(-1500)}`));
    else done(stdout);
  });
});

const CARGO_ENV = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const targetDir = (): string => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const cargo = (args: string[]): Promise<string> => exec('cargo', ['build', '--locked', '-q', ...args], CARGO_ENV)
  .catch((error: Error) => blocked(`cargo build ${args.join(' ')} failed: ${error.message.slice(-2000)}`));

let appBuilt: Promise<string> | undefined;
export function buildApp(): Promise<string> {
  appBuilt ??= (async () => {
    await cargo(['-p', 'deep-app', '--bin', 'deep-app']);
    mkdirSync(BIN, { recursive: true });
    const out = join(BIN, 'deep-app');
    copyFileSync(join(targetDir(), 'debug', 'deep-app'), out);
    return out;
  })();
  return appBuilt;
}

let coreBuilt: Promise<void> | undefined;
export function buildHubParts(): Promise<void> {
  coreBuilt ??= (async () => {
    await cargo(['--bin', 'deep-show']);
    const real = (path: string): string => { try { return realpathSync(path); } catch { return path; } };
    if (real(targetDir()) !== real(join(REPO, 'target')) || !existsSync(join(REPO, 'target', 'debug', 'deep-show'))) {
      blocked(`the hub runs the canvas core from ${join(REPO, 'target')} (packages/hub/src/canvas.ts) and cargo built it under ${targetDir()}; run without CARGO_TARGET_DIR`);
    }
    if (!existsSync(CLI)) blocked(`the built CLI isn't at ${CLI}; run npm run build --workspaces first`);
  })();
  return coreBuilt;
}

let compiled: Promise<string> | undefined;
function probeBinary(): Promise<string> {
  if (process.platform !== 'darwin') return Promise.resolve(blocked(`the app's window draws on macOS only; this is ${process.platform}`));
  compiled ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const out = join(BIN, `probe-${sha256File(join(SUITE, 'probe.swift')).slice(0, 12)}`);
    if (!existsSync(out) || statSync(out).size === 0) await exec('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), join(SUITE, 'probe.swift'), '-o', out]);
    return out;
  })();
  return compiled;
}
const probe = async <T>(...args: string[]): Promise<T> => JSON.parse(await exec(await probeBinary(), args)) as T;

export async function requireAScreenToReadFrom(): Promise<void> {
  const access = await probe<{ ax: boolean; screen: boolean; locked: boolean; console: boolean }>('access');
  if (access.locked) blocked('the screen is locked, so the app\'s window draws nothing a person could see');
  if (!access.console) blocked('this session is not the one on the screen, so no window of it is shown');
  if (!access.ax) blocked('this process has no Accessibility permission, so nothing can read the real window\'s nodes');
  if (!access.screen) blocked('this process has no Screen Recording permission, so nothing can read the real window\'s pixels');
}

export interface Node { role: string; name: string; frame: number[]; children: Node[] }
interface Win { id: number; frame: number[]; onscreen: boolean }
interface Covers { onscreen: boolean; covering: { owner: string; frame: number[] }[] }
interface Line { text: string; box: number[] }

const flatten = (root: Node): Node[] => [root, ...root.children.flatMap(flatten)];
export const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export interface Seen { names: string[]; lines: string[]; picture: string }
export const onPixels = (seen: Seen, text: string): boolean => squash(seen.lines.join('')).includes(squash(text));

export class App {
  private shots = 0;
  private constructor(readonly child: ChildProcess, private readonly dir: string, readonly err: () => string) {}
  get pid(): number { return this.child.pid!; }

  static async launch(binary: string, env: NodeJS.ProcessEnv, own: (pid: number | undefined) => void): Promise<App> {
    await probeBinary();
    const child = spawn(binary, [], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
    own(child.pid);
    let err = '';
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-8000); });
    const app = new App(child, realpathSync(mkdtempSync(join(tmpdir(), 'da1454-ac4-shots-'))), () => err);
    const exited = (): boolean => child.exitCode !== null || child.signalCode !== null;
    const shown = await until(async () => exited() || (await app.windows()).length > 0, LAUNCH_MS);
    if (exited()) blocked(`deep-app exited (${child.exitCode ?? child.signalCode}) before its window: ${err.slice(-800)}`);
    if (!shown) blocked(`deep-app showed no window in ${LAUNCH_MS} ms: ${err.slice(-800)}`);
    return app;
  }

  private windows(): Promise<Win[]> { return probe('windows', String(this.pid)); }

  private async main(): Promise<Win> {
    const list = await this.windows();
    return [...list].sort((a, b) => b.frame[2]! * b.frame[3]! - a.frame[2]! * a.frame[3]!)[0] ?? blocked(`deep-app has no window: ${this.err().slice(-500)}`);
  }

  async uncovered(): Promise<string> {
    await probe('front', String(this.pid)).catch(() => undefined);
    const win = await this.main();
    const covers = await probe<Covers>('covers', String(win.id));
    if (!covers.onscreen) return 'the app\'s window is not on the screen (minimized, hidden or on another Space)';
    if (covers.covering.length) return `the app's window is covered by ${covers.covering.map((c) => c.owner || 'a window').join(', ')}`;
    return '';
  }

  async see(): Promise<Seen | string> {
    const covered = await this.uncovered();
    if (covered) return covered;
    const win = await this.main();
    const tree = await probe<{ frame: number[]; tree: Node }[]>('tree', String(this.pid));
    const picture = join(this.dir, `shot-${++this.shots}.png`);
    await exec('/usr/sbin/screencapture', ['-x', '-o', `-l${win.id}`, picture]);
    const after = await this.uncovered();
    if (after) return after;
    const lines = (await probe<Line[]>('ocr', picture)).map((l) => l.text);
    return { names: tree.flatMap((w) => flatten(w.tree)).map((n) => n.name).filter(Boolean), lines, picture };
  }

  async stop(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    this.child.kill('SIGTERM');
    await until(async () => this.child.exitCode !== null || this.child.signalCode !== null, 5000);
    if (this.child.exitCode === null && this.child.signalCode === null) this.child.kill('SIGKILL');
  }
}

export async function openInTheApp(home: string, env: NodeJS.ProcessEnv, address: string): Promise<string> {
  const node = process.execPath;
  return new Promise((done) => {
    execFile(node, [CLI, 'open', address], { cwd: home, env, timeout: 30_000 }, (error, stdout, stderr) => {
      done(error ? `deep open ${address} failed: ${stdout.trim()} ${stderr.trim()}`.trim() : stdout.trim());
    });
  });
}
