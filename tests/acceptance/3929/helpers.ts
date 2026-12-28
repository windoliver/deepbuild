import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { cpus, homedir, loadavg } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export type Line = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const HOLD_GPU = fileURLToPath(new URL('./hold-gpu.mjs', import.meta.url));

export function bound(ms: number): Promise<void> {
  // deadline: only raced against the event a test waits for, so a wait that never ends becomes a result
  return new Promise<void>((done) => { setTimeout(done, ms).unref(); });
}

export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const show = (v: unknown, n = 800): string => JSON.stringify(v)?.slice(0, n) ?? String(v);
export const loadNow = (): string => `load ${loadavg()[0]!.toFixed(1)} on ${cpus().length} cores`;

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3929-'));
  made.push(dir);
  return dir;
}
const children = new Set<ChildProcess>();
const groups = new Set<number>();
const gone = (c: ChildProcess): boolean => c.exitCode !== null || c.signalCode !== null;
const exitOf = (c: ChildProcess): Promise<void> => (gone(c) ? Promise.resolve() : new Promise((done) => c.once('exit', () => done())));

export function signal(pid: number, sig: NodeJS.Signals): void {
  try { process.kill(pid, sig); } catch { }
}
export function signalGroup(pgid: number, sig: NodeJS.Signals): void {
  if (pgid <= 0) return;
  try { process.kill(-pgid, sig); } catch { }
}
export function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

async function cleanup(): Promise<void> {
  for (const pgid of groups) { signalGroup(pgid, 'SIGCONT'); signalGroup(pgid, 'SIGKILL'); }
  for (const child of children) if (!gone(child)) { child.kill('SIGCONT'); child.kill('SIGKILL'); }
  await Promise.race([Promise.all([...children].map(exitOf)), bound(10_000)]);
  children.clear();
  groups.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
afterAll(cleanup, 120_000);

const MARKERS = /^(CLAUDE|CURSOR|GROK|CODEX|ANTHROPIC|OPENAI|AWS_BEARER|DEEP_|XDG_)/;
function cleanEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (MARKERS.test(key) || key === 'AI_AGENT' || key === 'NODE_OPTIONS' || key.startsWith('GIT_') || key === 'MAKEFLAGS' || key === 'CARGO_MAKEFLAGS') continue;
    env[key] = value;
  }
  env['HOME'] = home;
  env['LC_ALL'] = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

interface Ran { code: number | null; stderr: string }
function runTo(command: string, args: readonly string[]): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: REPO, env: process.env, stdio: ['ignore', 'ignore', 'pipe'] });
    children.add(child);
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('close', (code) => done({ code, stderr }));
    child.on('error', (e) => done({ code: null, stderr: `${stderr}${e.message}` }));
  });
}

let showBuilt: Promise<string> | undefined;
export function deepShow(): Promise<string> {
  showBuilt ??= runTo('cargo', ['build', '--locked', '--bin', 'deep-show']).then((r) => {
    if (r.code !== 0) throw Error(`BLOCKED: cargo build --locked --bin deep-show failed: ${r.stderr.slice(-3000)}`);
    const bin = join(tempDir(), 'deep-show');
    copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
    return bin;
  });
  return showBuilt;
}
let hookBuilt: Promise<void> | undefined;
function deepHook(): Promise<void> {
  hookBuilt ??= runTo('cargo', ['build', '--locked', '-q', '-p', 'deep-hook']).then((r) => {
    if (r.code !== 0 || !existsSync(join(TARGET, 'debug', 'deep-hook'))) throw Error(`BLOCKED: cargo build -p deep-hook failed: ${r.stderr.slice(-3000)}`);
  });
  return hookBuilt;
}

export class Home {
  readonly dir = tempDir();
  readonly home = join(this.dir, 'h');
  readonly bin = join(this.dir, 'bin');
  readonly root = join(this.home, '.deepbuild');
  hubPid = 0;
  socket = '';
  constructor() {
    mkdirSync(join(this.home, '.claude'), { recursive: true });
    mkdirSync(this.bin);
    writeFileSync(join(this.bin, 'claude'), `#!/bin/sh\n[ "$1 $2" = "plugin list" ] && echo '[]'\nexit 0\n`, { mode: 0o755 });
  }
  get leaseDir(): string { return join(this.home, '.cache', 'deepbuild-gpu'); }
  get leaseFile(): string { return join(this.leaseDir, 'lease'); }
  env(): NodeJS.ProcessEnv {
    return cleanEnv(this.home, {
      PATH: `${this.bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
      SHELL: '/bin/sh',
      RUSTUP_HOME: process.env['RUSTUP_HOME'] ?? join(homedir(), '.rustup'),
      CARGO_HOME: process.env['CARGO_HOME'] ?? join(homedir(), '.cargo'),
      DEEP_HUB_TEST_CORES: '12',
    });
  }
  async startHub(): Promise<void> {
    if (!existsSync(CLI)) throw Error(`BLOCKED: the deep CLI (npm run build --workspaces) is not built at ${CLI}`);
    await deepHook();
    const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: this.env(), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    children.add(child);
    groups.add(child.pid!);
    let err = '';
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
    const ready = await Promise.race([
      new Promise<Line | undefined>((done) => {
        let first = '';
        child.stdout!.setEncoding('utf8').on('data', (d: string) => { first += d; if (first.includes('\n')) done(parseObject(first.split('\n')[0]!)); });
        child.on('exit', () => done(undefined));
      }),
      bound(120_000).then(() => undefined),
    ]);
    if (!ready || ready['ready'] !== true) expect.fail(`the hub didn't start: ${err.slice(0, 1500)}`);
    this.hubPid = child.pid!;
    this.socket = String(ready!['socket']).replace(/^unix:/, '');
  }
  token(): string { return readFileSync(join(this.root, 'control.token'), 'utf8').trim(); }
}

export interface Holder { pid: number; reply: Line | undefined }
export async function holdGpuExclusive(h: Home): Promise<Holder> {
  const child = spawn(NODE, [HOLD_GPU, h.socket, h.token(), 'exclusive'], { cwd: REPO, env: h.env(), stdio: ['pipe', 'pipe', 'pipe'] });
  children.add(child);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const reply = await Promise.race([
    new Promise<Line | undefined>((done) => {
      let out = '';
      child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) done(parseObject(out.split('\n')[0]!)); });
      child.on('exit', () => done(undefined));
    }),
    bound(60_000).then(() => undefined),
  ]);
  if (reply?.['result']?.['status'] !== 'granted' || reply['result']['lease']?.['mode'] !== 'exclusive') {
    expect.fail(`process A could not take the table's exclusive gpu lease: ${show(reply)} ${err.slice(0, 800)}`);
  }
  return { pid: child.pid!, reply };
}

const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
export function kitScenario(evidence: string): Line {
  return { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 640, 360] } }, docs: {}, calls: [{ call: 'kit', backends: ['gpu'] }] };
}

export interface KitEnd { code: number | null; signal: string | null; at: number; stdout: string; stderr: string }
export interface Kit { pid: number; done: Promise<KitEnd>; finished(): boolean; stderr(): string; said(re: RegExp, ms: number): Promise<boolean> }
export function startKit(bin: string, h: Home): Kit {
  const child = spawn(bin, ['run'], { cwd: REPO, env: h.env(), stdio: ['pipe', 'pipe', 'pipe'], detached: true });
  children.add(child);
  groups.add(child.pid!);
  let stdout = '';
  let stderr = '';
  let over = false;
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  child.stdin!.on('error', () => undefined);
  child.stdin!.end(`${JSON.stringify(kitScenario(join(h.dir, `evidence-${child.pid}`)))}\n`);
  let at = 0;
  child.on('exit', () => { at = Date.now(); });
  const done = new Promise<KitEnd>((finish) => child.on('close', (code, sig) => {
    over = true;
    finish({ code, signal: sig, at: at || Date.now(), stdout, stderr });
  }));
  const said = async (re: RegExp, ms: number): Promise<boolean> => {
    let fn: () => void = () => undefined;
    const heard = new Promise<boolean>((resolve) => {
      fn = () => { if (re.test(stderr)) resolve(true); else if (over) resolve(false); };
      child.stderr!.on('data', fn);
      void done.then(fn);
      fn();
    });
    const result = await Promise.race([heard, bound(ms).then(() => false)]);
    child.stderr!.off('data', fn);
    return result;
  };
  return { pid: child.pid!, done, finished: () => over, stderr: () => stderr, said };
}

export interface KitSeen { lease: Line; drew: boolean; gpu: string[] }
export function kitOf(e: KitEnd, what: string): KitSeen | string {
  if (e.code !== 0) return `${what}: deep-show run exited ${e.code ?? e.signal}; stdout ${e.stdout.slice(0, 400)}; stderr ${e.stderr.slice(-800)}`;
  const answer = parseObject(e.stdout.split('\n').find((l) => l.trim()) ?? '');
  const r = answer?.['replies']?.[0] as Line | undefined;
  if (answer?.['ok'] !== true || !r) return `${what}: deep-show run didn't answer the kit: ${e.stdout.slice(0, 400)}`;
  const gpu: string[] = [];
  for (const m of (r['modules'] ?? []) as Line[]) for (const p of (m['parts'] ?? []) as Line[]) for (const c of (p['cases'] ?? []) as Line[]) {
    if (c['backend'] === 'gpu') gpu.push(String(c['verdict']));
  }
  return { lease: (typeof r['lease'] === 'object' && r['lease'] !== null ? r['lease'] : {}) as Line, drew: gpu.some((v) => v === 'PASS' || v === 'FAIL'), gpu };
}

export function lockHolders(dir: string): number[] {
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return []; }
  const inodes = new Set(names.map((n) => statSync(join(dir, n), { throwIfNoEntry: false })?.ino).filter((i): i is number => typeof i === 'number').map(String));
  const pids = new Set<number>();
  for (const line of readFileSync('/proc/locks', 'utf8').split('\n')) {
    if (!line.trim() || line.includes('->')) continue;
    const fields = line.trim().split(/\s+/);
    const pid = Number(fields[4]);
    const inode = fields[5]?.split(':')[2];
    if (inode !== undefined && inodes.has(inode) && pid > 0) pids.add(pid);
  }
  return [...pids];
}

export function filePid(file: string): number | null {
  try { return Number(readFileSync(file, 'utf8').trim()) || null; } catch { return null; }
}

export interface Sighting { at: number; locks: number[]; named: number | null; holders: number[] }
export class LeaseWatch {
  readonly seen: Sighting[] = [];
  private readonly watcher: FSWatcher;
  private readonly heard = new Set<() => void>();
  constructor(readonly h: Home) {
    mkdirSync(h.leaseDir, { recursive: true });
    this.watcher = watch(h.leaseDir, () => this.look());
    this.look();
  }
  look(): number[] {
    const locks = lockHolders(this.h.leaseDir);
    const named = filePid(this.h.leaseFile);
    const list = [...new Set(named === null ? locks : [...locks, named])];
    this.seen.push({ at: Date.now(), locks, named, holders: list });
    for (const fn of [...this.heard]) fn();
    return list;
  }
  firstHeld(pid: number): number | undefined { return this.seen.find((s) => s.holders.includes(pid))?.at; }
  async holds(pid: number, ms: number): Promise<boolean> {
    let fn: () => void = () => undefined;
    const heard = new Promise<boolean>((resolve) => { fn = () => { if (this.firstHeld(pid) !== undefined) resolve(true); }; this.heard.add(fn); fn(); });
    const result = await Promise.race([heard, bound(ms).then(() => false)]);
    this.heard.delete(fn);
    return result;
  }
  stop(): void { this.watcher.close(); }
}

export function none(failures: readonly string[], what: string): void {
  if (failures.length) expect.fail(`${what}:\n- ${failures.join('\n- ')}`);
}
