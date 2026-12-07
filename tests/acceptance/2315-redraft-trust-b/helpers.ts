import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ReleaseEntry } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const SERVER = join(FIXTURES, 'server.mjs');
const NODE = process.execPath;
export const PROVIDER = 'tests/env-recorder';

export type Line = { [key: string]: any };

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_')) delete process.env[key];
let HOME: string | undefined;
function home(): string {
  if (!HOME || !existsSync(HOME)) {
    HOME = realpathSync(mkdtempSync('/tmp/dh2315t-home-'));
    process.env.HOME = HOME;
  }
  return HOME;
}

const made: string[] = [];
export function tempDir(): string {
  home();
  const dir = realpathSync(mkdtempSync('/tmp/dh2315t-'));
  made.push(dir);
  return dir;
}

const children = new Map<number, ChildProcess>();
const pidDirs = new Set<string>();
export function serverPids(dir: string): number[] {
  const at = join(dir, '.pids');
  return existsSync(at) ? readdirSync(at).flatMap((n) => (/^server\.(\d+)$/.test(n) ? [Number(n.slice('server.'.length))] : [])) : [];
}
const commandOf = (pid: number): string | undefined => {
  try {
    const out = execFileSync('/bin/ps', ['-ww', '-o', 'stat=,command=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
    return /^Z/.test(out) ? undefined : out;
  } catch {
    return undefined;
  }
};
export const alive = (pid: number): boolean => commandOf(pid) !== undefined;
const ours = (pid: number): boolean => {
  const c = commandOf(pid);
  return c !== undefined && (c.includes(SERVER) || c.includes(CLI));
};
const killQuietly = (pid: number, signal: NodeJS.Signals): void => {
  try { process.kill(pid, signal); } catch { return; }
};
afterAll(async () => {
  for (const dir of pidDirs) for (const pid of serverPids(dir)) if (ours(pid)) killQuietly(pid, 'SIGKILL');
  await Promise.all([...children.values()].map((child) => stopChild(child)));
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  if (HOME) rmSync(HOME, { recursive: true, force: true });
}, 60_000);

async function stopChild(child: ChildProcess): Promise<void> {
  const pid = child.pid;
  if (!pid || child.exitCode !== null || child.signalCode !== null || !ours(pid)) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  killQuietly(pid, 'SIGTERM');
  let timer: NodeJS.Timeout | undefined;
  // deadline: a hub that ignores SIGTERM is killed by its PID after 15 s, so a stop never hangs.
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), 15_000); });
  if ((await Promise.race([exited, late])) === 'late' && ours(pid)) killQuietly(pid, 'SIGKILL');
  clearTimeout(timer);
  children.delete(pid);
}

export async function within<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: bounds a wait for an event, so a hang fails naming what never came.
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(`timed out after ${ms} ms waiting for ${what}`)), ms); });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

const gitEnv = (): NodeJS.ProcessEnv => ({ ...process.env, HOME: home(), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' });
const git = (dir: string, ...args: string[]): string =>
  execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=dh2315', '-c', 'user.email=dh2315@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] });

export function makeProject(dir: string): string {
  const repo = join(dir, 'project');
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  const done = ['environment:', `  up: ${JSON.stringify(`'${NODE}' '${SERVER}'`)}`, '  ports: [web]', `  ready: { http: ${JSON.stringify('http://127.0.0.1:${web}/health')} }`, ''].join('\n');
  writeFileSync(join(repo, '.deepbuild/done.yaml'), done);
  writeFileSync(join(repo, '.gitignore'), '.pids/\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'test project');
  const real = realpathSync(repo);
  pidDirs.add(real);
  return real;
}

const DIST = (name: string): string => join(REPO, 'packages', name, 'dist/index.js');
export interface Package { folder: string; log: string; entry: ReleaseEntry }
export function recorderPackage(dir: string): Package {
  const folder = join(dir, 'recorder');
  cpSync(join(FIXTURES, 'recorder'), folder, { recursive: true });
  cpSync(join(folder, 'index.ts.fixture'), join(folder, 'index.ts'));
  rmSync(join(folder, 'index.ts.fixture'));
  const log = join(dir, 'recorder.log');
  writeFileSync(join(folder, 'recorder.json'), JSON.stringify({ record: DIST('record'), asks: DIST('asks'), supervisor: DIST('supervisor'), envLocal: DIST('env-local'), log }));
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
export function callsOnce(log: string, match: (lines: Line[]) => boolean, ms: number, what: string): Promise<Line[]> {
  return within(new Promise<Line[]>((resolve) => {
    const look = (): void => {
      const lines = calls(log);
      if (!match(lines)) return;
      watcher.close();
      resolve(lines);
    };
    const watcher = watch(dirname(log), look);
    look();
  }), ms, what).catch((error: Error) => { throw Error(`${error.message}; the replacement's log holds ${JSON.stringify(calls(log))}`); });
}

export async function installForTrustedProject(root: string, project: string, pkg: Package): Promise<void> {
  mkdirSync(root, { recursive: true });
  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await openTrust({ record, now: Date.now });
  const host = await openExtensionHost({ record, asks, supervisor, trust, home: root, release: [pkg.entry], now: Date.now });
  try {
    await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, project, true);
    await host.ready();
    const installed = await host.install({ from: pkg.folder, builtBy: null, project });
    if (!(installed.kits ?? []).some((k) => k.slot === 'environment@1' && k.fill === 'local' && k.verdict === 'PASS')) {
      throw Error(`BLOCKED: the replacement didn't install for ${project} with environment@1's kit passed: ${JSON.stringify(installed.kits)}`);
    }
    const checked = await host.check(installed);
    if (!checked.passed) throw Error(`BLOCKED: the replacement didn't pass its conformance: ${checked.reasons.join('; ')}`);
  } finally {
    await host.close().catch(() => undefined);
    await supervisor.close().catch(() => undefined);
    await record.close().catch(() => undefined);
  }
}

export interface Hub { root: string; socket: string; child: ChildProcess }
const childEnv = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({ ...process.env, HOME: home(), LC_ALL: 'C', ...extra });
export async function startHub(root: string, release: ReleaseEntry[]): Promise<Hub> {
  const confirm = join(dirname(root), 'confirm');
  writeFileSync(confirm, 'confirmed');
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
  const line = await within(first, 180_000, `the hub's ready line (deep hub run --root ${root})`).catch(() => undefined);
  if (!line?.ready) throw Error(`BLOCKED: the dev hub didn't start (deep hub run --root ${root}): ${err.slice(0, 2000)}`);
  return { root, socket: String(line.socket), child };
}
export const stopHub = (hub: Hub): Promise<void> => stopChild(hub.child);

export async function callAsCli(hub: Hub, method: string, params: unknown, ms = 300_000): Promise<Line> {
  const sock = net.connect(hub.socket);
  sock.setEncoding('utf8');
  sock.on('error', () => undefined);
  const id = `${method}#1`;
  let buffer = '';
  let greeted = false;
  const reply = new Promise<Line>((resolve) => {
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line: Line | undefined;
        try { line = JSON.parse(buffer.slice(0, i)) as Line; } catch { line = undefined; }
        buffer = buffer.slice(i + 1);
        if (!line) continue;
        if (!greeted) {
          greeted = true;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
          continue;
        }
        if (line.role === 'cli' && line.id === undefined) {
          sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
          continue;
        }
        if (line.id === id) resolve(line);
      }
    });
  });
  try {
    return await within(reply, ms, `the hub's reply to ${method}`);
  } finally {
    sock.destroy();
  }
}

export interface Ran { code: number | null; stdout: string; stderr: string; out: Line | undefined }
export function envUp(hub: Hub, cwd: string): Promise<Ran> {
  const child = spawn(NODE, [CLI, 'env', 'up', '--root', hub.root, '--json'], { cwd, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  children.set(child.pid!, child);
  let stdout = '';
  let stderr = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  const closed = new Promise<Ran>((resolve) => child.once('close', (code) => {
    children.delete(child.pid!);
    const parsed = stdout.trim().split('\n').reverse().map((l) => { try { return JSON.parse(l) as Line; } catch { return undefined; } });
    resolve({ code, stdout, stderr, out: parsed.find((l) => l !== undefined) });
  }));
  return within(closed, 300_000, `deep env up in ${cwd} to exit`);
}
export const shown = (ran: Ran): string => `exit ${ran.code}, stdout ${ran.stdout.trim().slice(0, 800)}, stderr ${ran.stderr.trim().slice(0, 800)}`;

export interface Loaded { hub: Hub; pkg: Package; project: string }
export async function hubWithProjectProvider(): Promise<Loaded> {
  const dir = tempDir();
  const project = makeProject(dir);
  const pkg = recorderPackage(dir);
  const root = join(dir, 'hub');
  await installForTrustedProject(root, project, pkg);
  const hub = await startHub(root, [pkg.entry]);
  return { hub, pkg, project };
}

export interface Up { ran: Ran; handle: Line; pid: number }
export async function upThroughProvider(loaded: Loaded): Promise<Up | string> {
  const ran = await envUp(loaded.hub, loaded.project);
  const ups = calls(loaded.pkg.log).filter((l) => l.call === 'up' && l.checkout === loaded.project && l.handle);
  const pids = serverPids(loaded.project);
  if (ran.code !== 0 || ups.length !== 1 || pids.length !== 1) {
    return `deep env up in ${loaded.project} ran through the project's ${PROVIDER} once, starting one stack (${shown(ran)}; ups ${JSON.stringify(ups)}; stacks ${JSON.stringify(pids)})`;
  }
  return { ran, handle: ups[0]!.handle as Line, pid: pids[0]! };
}

export const revokeTrust = (hub: Hub, folder: string): Promise<Line> => callAsCli(hub, 'project.trust', { folder, trusted: false });

export const downsOf = (log: string, handle: Line): Line[] => calls(log).filter((l) => l.call === 'down' && l.handle?.id === handle.id);
