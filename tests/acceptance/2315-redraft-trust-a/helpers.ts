import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ReleaseEntry } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const SERVER = join(FIXTURES, 'server.mjs');
const NODE = process.execPath;
export const PROVIDER = 'tests/env-recorder';

export type Line = { [key: string]: any };

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_')) delete process.env[key];
let HOME: string | undefined;
function home(): string {
  if (!HOME || !existsSync(HOME)) {
    HOME = realpathSync(mkdtempSync('/tmp/dh2315a-home-'));
    process.env.HOME = HOME;
  }
  return HOME;
}

const made: string[] = [];
function tempDir(): string {
  home();
  const dir = realpathSync(mkdtempSync('/tmp/dh2315a-'));
  made.push(dir);
  return dir;
}

const children = new Map<number, ChildProcess>();
const pidDirs = new Set<string>();
export function serverPids(dir: string): number[] {
  const at = join(dir, '.pids');
  return existsSync(at) ? readdirSync(at).flatMap((n) => (/^server\.(\d+)$/.test(n) ? [Number(n.slice('server.'.length))] : [])) : [];
}
function commandOf(pid: number): string | undefined {
  try {
    const out = execFileSync('/bin/ps', ['-ww', '-o', 'stat=,command=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
    return /^Z/.test(out) ? undefined : out;
  } catch {
    return undefined;
  }
}
export const alive = (pid: number): boolean => commandOf(pid) !== undefined;
const ours = (pid: number): boolean => {
  const c = commandOf(pid);
  return c !== undefined && (c.includes(SERVER) || c.includes(CLI));
};
async function stopChild(child: ChildProcess): Promise<void> {
  const pid = child.pid;
  if (!pid || child.exitCode !== null || child.signalCode !== null || !ours(pid)) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  try { process.kill(pid, 'SIGTERM'); } catch { return; }
  let timer: NodeJS.Timeout | undefined;
  // deadline: a hub that ignores SIGTERM is killed by its PID after 10 s, so cleanup never hangs.
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), 10_000); });
  if ((await Promise.race([exited, late])) === 'late' && ours(pid)) try { process.kill(pid, 'SIGKILL'); } catch { clearTimeout(timer); }
  clearTimeout(timer);
}
afterAll(async () => {
  for (const dir of pidDirs) for (const pid of serverPids(dir)) if (ours(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  await Promise.all([...children.values()].map((child) => stopChild(child)));
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  if (HOME) rmSync(HOME, { recursive: true, force: true });
}, 60_000);

async function within<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: only bounds a wait for an event, so a hang fails naming what never came.
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(`timed out after ${ms} ms waiting for ${what}`)), ms); });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

const gitEnv = (): NodeJS.ProcessEnv => ({ ...process.env, HOME: home(), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' });
const git = (dir: string, ...args: string[]): string =>
  execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=dh2315a', '-c', 'user.email=dh2315a@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] });

export interface Project { project: string; worktree: string }
function makeProject(dir: string): Project {
  const project = join(dir, 'project');
  mkdirSync(join(project, '.deepbuild'), { recursive: true });
  const done = ['environment:', `  up: ${JSON.stringify(`'${NODE}' '${SERVER}'`)}`, '  ports: [web]', `  ready: { http: ${JSON.stringify('http://127.0.0.1:${web}/health')} }`, ''].join('\n');
  writeFileSync(join(project, '.deepbuild/done.yaml'), done);
  writeFileSync(join(project, '.gitignore'), '.pids/\n');
  git(project, 'init', '-q', '-b', 'main');
  git(project, 'add', '-A');
  git(project, 'commit', '-q', '-m', 'test project');
  const worktree = join(dir, 'work');
  git(project, 'worktree', 'add', '-q', '-b', 'work', worktree);
  const real = { project: realpathSync(project), worktree: realpathSync(worktree) };
  pidDirs.add(real.project);
  pidDirs.add(real.worktree);
  return real;
}

const dist = (name: string): string => join(REPO, 'packages', name, 'dist/index.js');
export interface Package { folder: string; log: string; entry: ReleaseEntry }
function recorderPackage(dir: string): Package {
  const folder = join(dir, 'recorder');
  mkdirSync(folder, { recursive: true });
  cpSync(join(FIXTURES, 'recorder/index.ts.fixture'), join(folder, 'index.ts'));
  const log = join(dir, 'recorder.log');
  writeFileSync(join(folder, 'recorder.json'), JSON.stringify({ record: dist('record'), asks: dist('asks'), supervisor: dist('supervisor'), envLocal: dist('env-local'), log }));
  const manifest = { id: PROVIDER, version: '1.0.0', digest: `d1:${'0'.repeat(64)}`, environments: ['local'], replaces: ['deepbuild/env-local'], requires: { preview: ['deep.registerEnvironment'] } };
  writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { folder, log, entry: { id: PROVIDER, version: '1.0.0', digest: manifest.digest } };
}

export function calls(log: string): Line[] {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line);
}
export function callsOnceOrNow(log: string, match: (lines: Line[]) => boolean, ms: number): Promise<Line[]> {
  return new Promise<Line[]>((resolve) => {
    let timer: NodeJS.Timeout | undefined;
    const finish = (): void => {
      clearTimeout(timer);
      watcher.close();
      resolve(calls(log));
    };
    const watcher = watch(dirname(log), () => { if (match(calls(log))) finish(); });
    // deadline: bounds the wait for the provider's down, so a stop that never comes is read and judged, not hung on.
    timer = setTimeout(finish, ms);
    if (match(calls(log))) finish();
  });
}
export const upsIn = (log: string, folder: string): Line[] => calls(log).filter((l) => l.call === 'up' && l.checkout === folder && !l.error);
export const downsOf = (log: string, handle: string): Line[] => calls(log).filter((l) => l.call === 'down' && l.handle?.id === handle);

async function installForProject(root: string, pkg: Package, project: string): Promise<void> {
  mkdirSync(root, { recursive: true });
  const evidence = await openEvidenceStore({ root: join(root, 'evidence') });
  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now, evidence });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await openTrust({ record, now: Date.now });
  await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, project, true);
  const extensions = await openExtensionHost({ record, supervisor, trust, home: root, release: [pkg.entry], now: Date.now });
  try {
    await extensions.ready();
    const installed = await extensions.install({ from: pkg.folder, builtBy: null, project });
    const checked = await extensions.check(installed);
    if (!checked.passed) throw Error(`BLOCKED: the project's environment@1 package must pass its conformance: ${checked.reasons.join('; ')}`);
  } finally {
    await extensions.close();
    await supervisor.close();
    await record.close();
  }
}

export interface Hub { root: string; socket: string; child: ChildProcess; prompts: string; stderr(): string }
const childEnv = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({ ...process.env, HOME: home(), LC_ALL: 'C', ...extra });
async function startHub(root: string, release: ReleaseEntry[]): Promise<Hub> {
  const prompts = join(dirname(root), 'prompts.log');
  writeFileSync(prompts, '');
  const confirm = join(dirname(root), 'confirm.sh');
  writeFileSync(confirm, `#!/bin/sh\nprintf '%s\\n' "$1" >> '${prompts}'\nexit 0\n`);
  chmodSync(confirm, 0o755);
  const releaseFile = join(dirname(root), 'release.json');
  writeFileSync(releaseFile, JSON.stringify(release));
  const child = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: root, env: childEnv({ DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_RELEASE: releaseFile }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  children.set(child.pid!, child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const first = new Promise<Line | undefined>((resolve) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (!out.includes('\n')) return;
      try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); }
    });
    child.once('exit', () => resolve(undefined));
  });
  const line = await within(first, 120_000, `the hub's ready line (deep hub run --root ${root})`).catch(() => undefined);
  if (!line?.ready) throw Error(`BLOCKED: the dev hub didn't start (deep hub run --root ${root}): ${err.slice(0, 2000)}`);
  return { root, socket: String(line.socket), child, prompts, stderr: () => err };
}
export const stopHub = (hub: Hub): Promise<void> => stopChild(hub.child);

export interface World { hub: Hub; pkg: Package; project: string; worktree: string }
export async function hubWithProjectProvider(): Promise<World> {
  const dir = tempDir();
  const { project, worktree } = makeProject(dir);
  const pkg = recorderPackage(dir);
  const root = join(dir, 'hub');
  await installForProject(root, pkg, project);
  const hub = await startHub(root, [pkg.entry]);
  return { hub, pkg, project, worktree };
}

function parsed(text: string): Line | undefined {
  try { return JSON.parse(text) as Line; } catch { return undefined; }
}

export async function call(hub: Hub, method: string, params: unknown): Promise<Line> {
  const sock = net.connect(hub.socket);
  sock.setEncoding('utf8');
  sock.on('error', () => undefined);
  let buffer = '';
  const lines: Line[] = [];
  let wake: (() => void) | undefined;
  sock.on('data', (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const text = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      const line = parsed(text);
      if (line) lines.push(line);
    }
    wake?.();
  });
  const next = (match: (l: Line) => boolean, what: string): Promise<Line> => within(new Promise<Line>((resolve) => {
    const look = (): void => {
      const found = lines.find(match);
      if (found) resolve(found);
    };
    wake = look;
    look();
  }), 600_000, what);
  try {
    await next(() => true, "the hub's hello on its socket");
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    await next((l) => l.role === 'cli', "the cli role on the hub's socket");
    const id = `${method}#1`;
    sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    return await next((l) => l.id === id, `the hub's reply to ${method}`);
  } finally {
    sock.destroy();
  }
}
export const revokeTrust = (hub: Hub, folder: string): Promise<Line> => call(hub, 'project.trust', { folder, trusted: false });
export const prompts = (hub: Hub): string => readFileSync(hub.prompts, 'utf8');

export interface Ran { code: number | null; stdout: string; stderr: string; out: Line | undefined }
function deep(args: string[], cwd: string, ms: number): Promise<Ran> {
  const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  children.set(child.pid!, child);
  let stdout = '';
  let stderr = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  const closed = new Promise<Ran>((resolve) => child.once('close', (code) => {
    children.delete(child.pid!);
    const out = stdout.trim().split('\n').reverse().map(parsed).find((l) => l !== undefined);
    resolve({ code, stdout, stderr, out });
  }));
  return within(closed, ms, `deep ${args.join(' ')} in ${cwd} to exit`);
}
export const envUp = (hub: Hub, folder: string): Promise<Ran> => deep(['env', 'up', '--root', hub.root, '--json'], folder, 300_000);
export const shown = (ran: Ran): string => `exit ${ran.code}, stdout ${ran.stdout.trim().slice(0, 800)}, stderr ${ran.stderr.trim().slice(0, 800)}`;
