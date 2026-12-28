import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { afterAll, vi } from 'vitest';
import { packageDigest, type ReleaseEntry } from '../../../packages/extension-host/src/index.ts';
import { rootOf } from '../../../packages/hub/src/paths.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

export const ID = '#1788.175b982b';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const SERVER = join(FIXTURES, 'server.mjs');
const NODE = process.execPath;
export const D = 'tests/d';
export const SANDBOXED = ['a', 'b', 'c'] as const;
export const ENV_DEADLINE_MS = 8_000;
const LEASE = { kind: 'dhold', key: 'd-one' };

export type Line = { [key: string]: any };

for (const key of Object.keys(process.env)) {
  if (key.startsWith('DEEP_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'AI_AGENT') delete process.env[key];
}
const made: string[] = [];
const HOME = realpathSync(mkdtempSync('/tmp/dh1788r-home-'));
made.push(HOME);
process.env.HOME = HOME;
process.env.XDG_CACHE_HOME = join(HOME, '.cache');

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1788r-'));
  made.push(dir);
  return dir;
}

const children = new Map<number, ChildProcess>();
const pidDirs = new Set<string>();
const command = (pid: number): string | undefined => {
  try {
    const out = execFileSync('/bin/ps', ['-ww', '-o', 'stat=,command=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
    return /^Z/.test(out) ? undefined : out;
  } catch {
    return undefined;
  }
};
const ours = (pid: number): boolean => {
  const c = command(pid);
  return c !== undefined && (c.includes(SERVER) || c.includes(CLI) || made.some((dir) => c.includes(dir)));
};
const sandboxPids = new Set<number>();
function serverPids(dir: string): number[] {
  const at = join(dir, '.pids');
  return existsSync(at) ? readdirSync(at).flatMap((n) => (/^server\.(\d+)$/.test(n) ? [Number(n.slice('server.'.length))] : [])) : [];
}
async function stopChild(child: ChildProcess): Promise<void> {
  const pid = child.pid;
  if (!pid || child.exitCode !== null || child.signalCode !== null || !ours(pid)) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  try { process.kill(pid, 'SIGTERM'); } catch { return; }
  let timer: NodeJS.Timeout | undefined;
  // deadline: a child that ignores SIGTERM is killed by its PID after 30 s, so cleanup never hangs.
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), 30_000); });
  if ((await Promise.race([exited, late])) === 'late' && ours(pid)) try { process.kill(pid, 'SIGKILL'); } catch { return; }
  clearTimeout(timer);
}
afterAll(async () => {
  await Promise.all([...children.values()].map((child) => stopChild(child)));
  for (const pid of sandboxPids) if (ours(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  for (const dir of pidDirs) for (const pid of serverPids(dir)) if (ours(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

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

const gitEnv = (): NodeJS.ProcessEnv => ({ ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' });
const git = (dir: string, ...args: string[]): string =>
  execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=dh1788r', '-c', 'user.email=dh1788r@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
export function makeWorktree(dir: string): string {
  const repo = join(dir, 'repo');
  const seconds = ENV_DEADLINE_MS / 1000;
  const done = ['environment:', `  up: ${JSON.stringify(`'${NODE}' '${SERVER}'`)}`, '  ports: [web]', `  ready: { http: ${JSON.stringify('http://127.0.0.1:${web}/health')}, within: ${seconds} }`, ''].join('\n');
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  writeFileSync(join(repo, '.deepbuild/done.yaml'), done);
  writeFileSync(join(repo, '.gitignore'), '.pids/\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'test repo');
  const worktree = join(dir, 'work');
  git(repo, 'worktree', 'add', '-q', '-b', 'work', worktree);
  pidDirs.add(realpathSync(worktree));
  pidDirs.add(realpathSync(repo));
  return realpathSync(worktree);
}

export interface Package { id: string; folder: string; entry: ReleaseEntry }
function seal(folder: string, manifest: Record<string, unknown>): ReleaseEntry {
  writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: `d1:${'0'.repeat(64)}` }, null, 2)}\n`);
  const digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest }, null, 2)}\n`);
  return { id: String(manifest.id), version: String(manifest.version), digest };
}
const DIST = (name: string): string => join(REPO, 'packages', name, 'dist/index.js');
export interface DPackage extends Package { log: string; plant: string }
export function dPackage(dir: string): DPackage {
  const folder = join(dir, 'd');
  mkdirSync(folder, { recursive: true });
  cpSync(join(FIXTURES, 'd/index.ts.fixture'), join(folder, 'index.ts'));
  const log = join(dir, 'd.log');
  const plant = join(dir, 'd.plant');
  writeFileSync(join(folder, 'd.json'), JSON.stringify({ record: DIST('record'), asks: DIST('asks'), supervisor: DIST('supervisor'), envLocal: DIST('env-local'), log, plant, lease: LEASE }));
  const entry = seal(folder, {
    id: D, version: '1.0.0', environments: ['local'], replaces: ['deepbuild/env-local'],
    leases: [{ name: LEASE.kind, match: 'exact', cap: 10, cooldown: 0, cost: 0 }],
    requires: { preview: ['deep.registerEnvironment', 'deep.lease'] },
  });
  return { id: D, folder, entry, log, plant };
}
export function sandboxedPackage(dir: string, name: string): Package {
  const folder = join(dir, name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'index.ts'), readFileSync(join(FIXTURES, 'sandboxed/index.ts.fixture'), 'utf8').replaceAll('__NAME__', name));
  const entry = seal(folder, {
    id: `tests/${name}`, version: '1.0.0', access: { words: ['record'] }, actions: [`ext.${name}.ping`],
    requires: { preview: ['deep.on', 'deep.schedule', 'deep.registerAction'] },
  });
  return { id: `tests/${name}`, folder, entry };
}
export function dCalls(pkg: DPackage): Line[] {
  if (!existsSync(pkg.log)) return [];
  return readFileSync(pkg.log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line);
}

export interface Hub { root: string; socket: string; child: ChildProcess; exited: Promise<number>; stderr(): string }
const childEnv = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({ ...process.env, LC_ALL: 'C', ...extra });
export async function startHub(root: string, release: ReleaseEntry[]): Promise<Hub> {
  mkdirSync(root, { recursive: true });
  const confirm = join(dirname(root), 'confirm');
  writeFileSync(confirm, 'confirmed');
  const releaseFile = join(dirname(root), 'release.json');
  writeFileSync(releaseFile, JSON.stringify(release));
  const env = childEnv({ DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_RELEASE: releaseFile, DEEP_HUB_TEST_CLOCK: String(Date.now()), DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  const child = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  children.set(child.pid!, child);
  const exited = new Promise<number>((resolve) => child.once('exit', () => resolve(Date.now())));
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const first = new Promise<Line | undefined>((resolve) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (!out.includes('\n')) return;
      try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); }
    });
    void exited.then(() => resolve(undefined));
  });
  const line = await within(first, 120_000, `the hub's ready line (deep hub run --root ${root})`).catch(() => undefined);
  if (!line?.ready) throw Error(`BLOCKED: the dev hub didn't start (deep hub run --root ${root}): ${err.slice(0, 2000)}`);
  return { root, socket: String(line.socket), child, exited, stderr: () => err };
}

export class Client {
  private buffer = '';
  private readonly waiting = new Map<string, (line: Line) => void>();
  private ids = 0;
  private constructor(private readonly sock: net.Socket) {}
  static async open(hub: Hub): Promise<Client> {
    const sock = net.connect(hub.socket);
    const c = new Client(sock);
    let hello!: () => void;
    const first = new Promise<void>((resolve) => { hello = resolve; });
    let greeted!: () => void;
    const roled = new Promise<void>((resolve) => { greeted = resolve; });
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      c.buffer += chunk;
      for (let i = c.buffer.indexOf('\n'); i >= 0; i = c.buffer.indexOf('\n')) {
        let line: Line | undefined;
        try { line = JSON.parse(c.buffer.slice(0, i)) as Line; } catch { line = undefined; }
        c.buffer = c.buffer.slice(i + 1);
        if (!line) continue;
        hello();
        if (typeof line.id === 'string' && c.waiting.has(line.id)) c.waiting.get(line.id)!(line);
        else if (line.role === 'cli') greeted();
      }
    });
    sock.on('error', () => undefined);
    await within(first, 30_000, 'the hub\'s hello on its socket');
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    await within(roled, 30_000, 'the cli role on the hub\'s socket');
    return c;
  }
  async call(method: string, params: unknown, ms = 600_000): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    const reply = new Promise<Line>((resolve) => this.waiting.set(id, resolve));
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    return within(reply, ms, `the hub's reply to ${method}`);
  }
  close(): void { this.sock.destroy(); }
}

export async function install(hub: Hub, pkg: Package): Promise<void> {
  const c = await Client.open(hub);
  try {
    const reply = await c.call('extension.install', { from: pkg.folder });
    if ('error' in reply || reply.result?.status !== 'installed' || reply.result?.not_loaded) {
      throw Error(`BLOCKED: ${pkg.id} didn't install and load through the hub's extension.install: ${JSON.stringify(reply)}`);
    }
  } finally {
    c.close();
  }
}

export async function hubEvents(hub: Hub, kinds: string[]): Promise<Line[]> {
  const c = await Client.open(hub);
  try {
    const events: Line[] = [];
    for (let after = 0; ;) {
      const reply = await c.call('events.read', { after, limit: 1000, kinds });
      if ('error' in reply) throw Error(`BLOCKED: events.read on the hub's socket refused: ${JSON.stringify(reply.error)}`);
      const page = reply.result.events as Line[];
      events.push(...page);
      if (!page.length || (page.length < 1000 && !reply.result.more)) return events;
      after = Number(reply.result.log_pos);
    }
  } finally {
    c.close();
  }
}

export function ledgerEvents(root: string, kinds: string[]): Line[] {
  const db = new Database(rootOf(root).ledger, { readonly: true, fileMustExist: true });
  try {
    const rows = db.prepare(`SELECT kind, subject, data FROM events WHERE kind IN (${kinds.map(() => '?').join(', ')}) ORDER BY log_pos`).all(...kinds) as { kind: string; subject: string | null; data: string }[];
    return rows.map((r) => ({ kind: r.kind, subject: r.subject, data: JSON.parse(r.data) as Line }));
  } finally {
    db.close();
  }
}

export function hubState(root: string): string {
  const path = rootOf(root).state;
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : '(no state file)';
}

export interface Ran { code: number | null; stdout: string; stderr: string; out: Line | undefined }
export function envUp(hub: Hub, worktree: string): Promise<Ran> {
  const child = spawn(NODE, [CLI, 'env', 'up', '--root', hub.root, '--json'], { cwd: worktree, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  children.set(child.pid!, child);
  let stdout = '';
  let stderr = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  const closed = new Promise<Ran>((resolve) => child.once('close', (code) => {
    children.delete(child.pid!);
    let out: Line | undefined;
    for (const line of stdout.trim().split('\n').reverse()) {
      try { out = JSON.parse(line) as Line; break; } catch { continue; }
    }
    resolve({ code, stdout, stderr, out });
  }));
  return within(closed, 300_000, `deep env up in ${worktree} to exit`);
}

export function liveProcesses(events: Line[]): { run: string; pid: number }[] {
  const live = new Map<string, { run: string; pid: number }>();
  for (const e of events) {
    const key = `${e.data?.run} ${e.data?.pid}`;
    if (e.kind === 'process.tracked') live.set(key, { run: String(e.data.run), pid: Number(e.data.pid) });
    else if (e.kind === 'process.ended') live.delete(key);
  }
  for (const p of live.values()) sandboxPids.add(p.pid);
  return [...live.values()];
}

export function heldLeases(events: Line[], holder: string): Line[] {
  const released = new Set(events.filter((e) => e.kind === 'lease.released').map((e) => e.subject));
  return events.filter((e) => e.kind === 'lease.acquired' && e.data?.holder === holder && e.data?.run === undefined && !released.has(e.subject));
}

export interface World { hub: Hub; d: DPackage; worktree: string }
export async function stopWorld(): Promise<World> {
  const dir = tempDir();
  const d = dPackage(dir);
  const sandboxed = SANDBOXED.map((name) => sandboxedPackage(dir, name));
  const hub = await startHub(join(dir, 'hub'), [d.entry]);
  for (const pkg of [d, ...sandboxed]) await install(hub, pkg);
  const worktree = makeWorktree(dir);
  const up = await envUp(hub, worktree);
  if (up.code !== 0 || up.out?.status !== 'ready') throw Error(`BLOCKED: deep env up through ${D}'s environment didn't come up ready: exit ${up.code}, ${up.stdout.slice(0, 800)} ${up.stderr.slice(0, 800)}`);
  return { hub, d, worktree };
}

export async function stopHub(hub: Hub, ms: number): Promise<number | undefined> {
  const c = await Client.open(hub);
  try {
    const reply = await c.call('hub.stop', {});
    if ('error' in reply) throw Error(`BLOCKED: hub.stop on the hub's socket refused: ${JSON.stringify(reply.error)}`);
    return await within(hub.exited, ms, 'the hub\'s process to exit after its stop').catch(() => undefined);
  } finally {
    c.close();
  }
}
