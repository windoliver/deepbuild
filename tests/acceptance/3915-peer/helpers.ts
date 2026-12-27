import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { Conn, NODE, REPO, childEnv, makeHome, own, rootOf, run, tempDir, type Line, type Ran } from '../26/helpers.ts';

export const BUILD_DEEP_HOOK = 'cargo build --locked -p deep-hook';
export const OLD_ADVICE = 'Run it again from your own terminal';

const LEFT_AT_THE_TOP = new Set(['.git', '.claude', 'target', 'node_modules', 'tests', 'docs', 'reports']);
const DEEP_HOOK_FILE = /^deep-hook(?:\.exe|\.d|\.pdb)?$/;

export interface Checkout { root: string; cli: string }
export interface NoHookHub { pid: number; home: string; socket: string; checkout: Checkout; output(): string }

function linkInto(from: string, to: string): void {
  symlinkSync(from, to, lstatSync(from).isDirectory() ? 'dir' : 'file');
}

function linkModules(checkout: string): void {
  const modules = join(REPO, 'node_modules');
  const into = join(checkout, 'node_modules');
  mkdirSync(into);
  for (const entry of readdirSync(modules)) {
    if (entry === '.bin') continue;
    if (entry !== '@deepbuild') { linkInto(join(modules, entry), join(into, entry)); continue; }
    mkdirSync(join(into, entry));
    for (const name of readdirSync(join(modules, entry))) {
      if (name.startsWith('deep-hook-')) continue;
      const real = realpathSync(join(modules, entry, name));
      const inPackages = relative(join(REPO, 'packages'), real);
      const target = inPackages.startsWith('..') ? real : join(checkout, 'packages', inPackages);
      linkInto(target, join(into, entry, name));
    }
  }
  for (const pkg of readdirSync(join(REPO, 'packages'))) {
    const nested = join(REPO, 'packages', pkg, 'node_modules');
    if (existsSync(nested) && existsSync(join(checkout, 'packages', pkg))) linkInto(nested, join(checkout, 'packages', pkg, 'node_modules'));
  }
}

function linkBuildsButDeepHook(checkout: string): void {
  const built = join(REPO, 'target');
  if (!existsSync(built)) return;
  mkdirSync(join(checkout, 'target'));
  for (const entry of readdirSync(built)) {
    if (entry !== 'debug' && entry !== 'release') { linkInto(join(built, entry), join(checkout, 'target', entry)); continue; }
    mkdirSync(join(checkout, 'target', entry));
    for (const file of readdirSync(join(built, entry))) if (!DEEP_HOOK_FILE.test(file)) linkInto(join(built, entry, file), join(checkout, 'target', entry, file));
  }
}

export function checkoutWithNoDeepHook(): Checkout {
  const cli = join(REPO, 'packages/cli/dist/main.js');
  if (!existsSync(cli)) throw Error(`BLOCKED: ${cli} isn't built: npm run build --workspaces first`);
  if (!existsSync(join(REPO, 'node_modules'))) throw Error('BLOCKED: no node_modules in this checkout: npm ci first');
  const root = join(tempDir(), 'checkout');
  cpSync(REPO, root, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (path) => {
      const rel = relative(REPO, path);
      if (rel === '') return true;
      if (!rel.includes(sep) && LEFT_AT_THE_TOP.has(rel)) return false;
      return basename(path) !== 'node_modules';
    },
  });
  linkModules(root);
  linkBuildsButDeepHook(root);
  const hooks = ['release', 'debug'].map((p) => join(root, 'target', p, 'deep-hook')).filter((p) => existsSync(p));
  const packaged = readdirSync(join(root, 'node_modules', '@deepbuild')).filter((n) => n.startsWith('deep-hook-'));
  if (hooks.length || packaged.length) throw Error(`BLOCKED: the copy still holds a deep-hook: ${[...hooks, ...packaged].join(', ')}`);
  return { root, cli: join(root, 'packages/cli/dist/main.js') };
}

const parse = (raw: string): Line | undefined => { try { return JSON.parse(raw) as Line; } catch { return undefined; } };

export async function startHubWithNoDeepHook(): Promise<NoHookHub> {
  const checkout = checkoutWithNoDeepHook();
  const { home } = makeHome();
  const child = spawn(NODE, [checkout.cli, 'hub', 'run'], { cwd: checkout.root, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    // deadline: a hub that never says it is ready fails the start instead of hanging the file
    const timer = setTimeout(() => resolve(false), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (first.includes('\n')) { clearTimeout(timer); resolve(parse(first.split('\n')[0]!)?.ready === true); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the hub with no deep-hook built didn't start: ${out.slice(0, 2000)}`);
  return { pid: child.pid!, home, socket: join(rootOf(home), 'hub.sock'), checkout, output: () => out };
}

export function thisProcessAsTheCliNamesIt(): { pid: number; start: string } {
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return { pid: process.pid, start };
}

export async function cliConnection(hub: NoHookHub, peer?: { pid: number; start: string }): Promise<Conn> {
  const token = readFileSync(join(rootOf(hub.home), 'control.token'), 'utf8').trim();
  const { conn, answer } = await Conn.open(hub.socket, { hello: 'cli', token, ...(peer ? { peer } : {}) });
  if (answer?.role !== 'cli') throw Error(`BLOCKED: the hub refused the cli hello: ${JSON.stringify(answer)}`);
  return conn;
}

export async function gitCheckout(): Promise<string> {
  const dir = join(tempDir(), 'repo');
  mkdirSync(dir);
  const git = (...args: string[]): Promise<Ran> => run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir });
  for (const args of [['init', '-q', '-b', 'main'], ['commit', '-q', '--allow-empty', '-m', 'first']]) {
    const r = await git(...args);
    if (r.code !== 0) throw Error(`BLOCKED: git ${args.join(' ')} failed: ${r.stderr}`);
  }
  return realpathSync(dir);
}

export function guardedCalls(repo: string): [string, Line][] {
  return [
    ['lease.wait', { command: 'true', cwd: repo, kinds: [] }],
    ['lease.gpu', { mode: 'shared', what: 'deep-show', cwd: repo }],
    ['work.approve', { repo, scope: 'work through #12 with Claude Code, one at a time' }],
    ['start.approve', { repo, issues: [12], agents: ['claude-code'], at_once: 1, plan_share: 100 }],
    ['env.up', { worktree: repo }],
    ['env.down', { worktree: repo }],
  ];
}

export async function codesOf(conn: Conn, calls: [string, Line][]): Promise<Record<string, string>> {
  const codes: Record<string, string> = {};
  for (const [method, params] of calls) {
    const reply = await conn.call(method, params).catch((error: Error) => ({ unanswered: error.message }));
    codes[method] = 'error' in reply ? String(reply.error.code) : 'unanswered' in reply ? `no reply: ${String(reply.unanswered)}` : `served: ${JSON.stringify(reply.result).slice(0, 300)}`;
  }
  return codes;
}

export const deepFrom = (hub: NoHookHub, cwd: string, args: readonly string[]): Promise<Ran> =>
  run(NODE, [hub.checkout.cli, ...args], { cwd, env: childEnv(hub.home) });
