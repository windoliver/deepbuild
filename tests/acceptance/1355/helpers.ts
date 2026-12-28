import { execFileSync, spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import type { AskKind } from '../../../packages/asks/src/index.ts';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection } from '../../../packages/record/src/index.ts';
import { withDeclared } from '../declared.ts';
import { withPlans } from '../plans.ts';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const NODE = process.execPath;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

export const AC1 = 'AC1 #1355.ba700e9e';
export const AC2 = 'AC2 #1355.c98a538d';
export const AC3 = 'AC3 #1355.d1288d0d';
export const AC4 = 'AC4 #1355.da5a2778';
export const AC5 = 'AC5 #1355.c3da8c2e';

export type Line = { [key: string]: unknown };
export interface Ev { id: string; kind: string; log_pos: number; subject?: string; data: Line }
export interface Ran { code: number | null; stdout: string; stderr: string }
export interface World { dir: string; home: string; root: string; env: NodeJS.ProcessEnv }
export interface Hub { socket: string; root: string }

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export function parsed(text: string): Line | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
}

export function requireWindows(): void {
  if (process.platform !== 'win32') blocked(`this criterion is Windows' own and this machine runs ${process.platform}, where nothing of it can read PASS; run it on the reference Windows machine (README: How to run)`);
  if (!existsSync(CLI)) blocked('packages/cli/dist/main.js is missing; run npm run build --workspaces first');
}

const homes = [homedir()];
export const tilde = (text: string): string => homes.reduce((plain, home) => plain.replaceAll(home, '~').replaceAll(home.replaceAll('\\', '/'), '~'), text);

const worlds: string[] = [];
const KEPT_OUT = /^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|AWS_BEARER|GH_|GITHUB_|GIT_|NODE_OPTIONS$)/i;
export function makeWorld(): World {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh1355-')));
  worlds.push(dir);
  const [home, local, roaming, temp] = ['h', 'l', 'a', 't'].map((name) => { mkdirSync(join(dir, name)); return join(dir, name); }) as [string, string, string, string];
  homes.unshift(home);
  const set: Record<string, string> = { HOME: home, USERPROFILE: home, HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2), LOCALAPPDATA: local, APPDATA: roaming, TEMP: temp, TMP: temp, GIT_CONFIG_NOSYSTEM: '1' };
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!KEPT_OUT.test(key) && !(key.toUpperCase() in set)) env[key] = value;
  return { dir, home, root: join(local, 'DeepBuild'), env: { ...env, ...set } };
}

export function until(done: () => boolean, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    let turn: NodeJS.Immediate;
    // deadline: a wait whose event never comes ends here and reads false, a failure in place of a hang
    const bound = setTimeout(() => { clearImmediate(turn); resolve(false); }, ms);
    const look = (): void => { if (done()) { clearTimeout(bound); resolve(true); } else turn = setImmediate(look); };
    turn = setImmediate(look);
  });
}

interface Proc { parent: number; start: bigint }
interface Child { process: ChildProcess; from: number; to?: number }
const spawned: Child[] = [];
const owned = new Map<number, bigint>();
const millis = (start: bigint): number => Number(start / 10_000n) - 11_644_473_600_000;
function processes(): Map<number, Proc> {
  const all = new Map<number, Proc>();
  if (process.platform !== 'win32') return all;
  const shell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const each = "Get-CimInstance Win32_Process | ForEach-Object { if ($_.CreationDate) { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, $_.CreationDate.ToFileTimeUtc() } }";
  const listed = execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command', each], { encoding: 'utf8', windowsHide: true });
  for (const found of listed.matchAll(/^(\d+) (\d+) (\d+)\s*$/gm)) all.set(Number(found[1]), { parent: Number(found[2]), start: BigInt(found[3]!) });
  return all;
}
export const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};
const stopped = (pid: number): boolean => {
  try { process.kill(pid); return true; } catch { return false; }
};
export function own(pid: number): void {
  const found = processes().get(pid);
  if (found && !owned.has(pid)) owned.set(pid, found.start);
}
export function start(command: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv, stdio: StdioOptions): ChildProcess {
  const from = Date.now();
  const entry: Child = { process: spawn(command, args, { cwd, env, stdio, windowsHide: true }), from };
  spawned.push(entry);
  entry.process.once('exit', () => { entry.to = Date.now(); });
  return entry.process;
}
export async function stopOwned(): Promise<void> {
  if (!spawned.length && !owned.size) return;
  const now = processes();
  const ours = new Map<number, bigint>();
  for (const [pid, first] of owned) if (now.get(pid)?.start === first) ours.set(pid, first);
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
  owned.clear();
}
export async function cleanup(): Promise<void> {
  await stopOwned();
  for (const dir of worlds.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}

export function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; ms: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = start(command, args, o.cwd, o.env, ['ignore', 'pipe', 'pipe']);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (text: string) => { stdout += text; });
    child.stderr!.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
    // deadline: a command that never ends is stopped at its bound, a failure in place of a hang
    const bound = setTimeout(() => child.kill(), o.ms);
    child.on('error', (error) => { clearTimeout(bound); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(bound); resolve({ code, stdout, stderr }); });
  });
}
export const deep = (w: World, args: readonly string[], env: NodeJS.ProcessEnv = {}, ms = 3 * MINUTE): Promise<Ran> => run(NODE, [CLI, ...args], { env: { ...w.env, ...env }, cwd: w.dir, ms });
export const said = (r: Ran): string => `${r.stdout}${r.stderr}`;
export const shown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(tilde(r.stdout).slice(0, 1200))}, stderr ${JSON.stringify(tilde(r.stderr).slice(0, 1200))}`;

export function built(w: World, name: string): string {
  const program = join(w.dir, `${name}.exe`);
  try {
    execFileSync('rustc', ['--edition', '2021', '-C', 'target-feature=+crt-static', '-o', program, join(FIXTURES, `${name}.rs`)], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch (error) {
    blocked(`rustc couldn't build fixtures/${name}.rs, a program these tests run on Windows: ${tilde(String((error as { stderr?: unknown }).stderr ?? error)).slice(0, 600)}; install the toolchain rust-toolchain.toml names`);
  }
  return program;
}

export async function requireOwnHome(w: World): Promise<void> {
  const answering = await deep(w, ['hub', 'status']);
  if (answering.code === 0) blocked("a hub already answers in this test's new home, so this build reads another home than the one its environment names (USERPROFILE, LOCALAPPDATA, APPDATA); nothing was started");
}
export async function startHub(w: World, env: NodeJS.ProcessEnv = {}): Promise<Hub> {
  await requireOwnHome(w);
  const child = start(NODE, [CLI, 'hub', 'run'], w.dir, { ...w.env, ...env }, ['ignore', 'pipe', 'pipe']);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { err = `${err}${text}`.slice(-4000); });
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: a hub that says nothing for two minutes didn't start
    const bound = setTimeout(() => resolve(undefined), 2 * MINUTE);
    child.stdout!.setEncoding('utf8').on('data', (text: string) => {
      out += text;
      if (out.includes('\n')) { clearTimeout(bound); resolve(parsed(out.split('\n')[0]!)); }
    });
    child.on('error', () => { clearTimeout(bound); resolve(undefined); });
    child.on('close', () => { clearTimeout(bound); resolve(undefined); });
  });
  const socket = ready?.ready === true ? ready.socket : undefined;
  const lines = tilde(err.trim() || out.trim()).split(/\r?\n/);
  if (typeof socket !== 'string') return blocked(`no hub starts here${env.DEEP_HUB_PLANT ? ` with DEEP_HUB_PLANT=${env.DEEP_HUB_PLANT}` : ''}: deep hub run said ${JSON.stringify(lines.find((line) => /^(deep hub:|\w*Error:)/.test(line)) ?? lines[0])}`);
  if (!existsSync(join(w.root, 'control.token'))) throw Error("the hub runs, but it wrote no control token at %LOCALAPPDATA%\\DeepBuild\\control.token, where the design keeps the hub's files on Windows");
  return { socket, root: w.root };
}

export function call(hub: Hub, method: string, params: Line, ms = MINUTE): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a call the hub never answers fails at its bound, a failure in place of a hang
    const bound = setTimeout(() => { sock.destroy(); reject(Error(`the hub gave no answer to ${method} within ${ms} ms`)); }, ms);
    const settle = (act: () => void): void => { clearTimeout(bound); sock.destroy(); act(); };
    sock.setEncoding('utf8');
    sock.on('error', (error) => settle(() => reject(error)));
    sock.on('close', () => settle(() => reject(Error(`the hub closed the connection before it answered ${method}`))));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = parsed(buffer.slice(0, at)) ?? {};
        buffer = buffer.slice(at + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1 && 'error' in line) settle(() => reject(Error(`the hub refused this test's hello as the CLI: ${tilde(JSON.stringify(line.error))}`)));
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: method, method, params })}\n`); }
        else if (line.id === method) settle(() => ('error' in line ? reject(Error(`${method} was refused: ${tilde(JSON.stringify(line.error))}`)) : resolve(line.result as Line)));
      }
    });
  });
}
export async function events(hub: Hub): Promise<Ev[]> {
  const all: Ev[] = [];
  for (;;) {
    const page = await call(hub, 'events.read', { after: all.at(-1)?.log_pos ?? 0, limit: 1000 });
    const read = page.events as Ev[];
    all.push(...read);
    if (!read.length || (read.length < 1000 && page.more !== true)) return all;
  }
}
async function eventually<T>(look: () => Promise<T | undefined>, ms: number, what: string): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const found = await look();
    if (found !== undefined) return found;
    if (Date.now() > deadline) throw Error(`${what} within ${ms} ms`);
    await new Promise((turn) => setImmediate(turn));
  }
}
export const finished = (hub: Hub, run: string): Promise<Ev> => eventually(async () => (await events(hub)).find((e) => e.kind === 'run.finished' && e.data.run === run), 3 * MINUTE, `the hub never recorded ${run} as finished`);
export const claim = (): string => `claim:${ulid(Date.now())}`;
export const COMMIT = 'c'.repeat(40);

function worktree(w: World): string {
  const dir = join(w.dir, 'w');
  if (existsSync(dir)) return dir;
  mkdirSync(dir);
  writeFileSync(join(dir, 'notes.md'), 'notes\n');
  try {
    for (const args of [['init', '-q', '-b', 'main'], ['add', '.'], ['commit', '-q', '-m', 'init']]) execFileSync('git', ['-c', 'user.name=dh1355', '-c', 'user.email=dh1355@example.test', ...args], { cwd: dir, env: w.env, stdio: 'ignore', windowsHide: true });
  } catch (error) {
    blocked(`git couldn't make the session's worktree: ${tilde(String(error)).slice(0, 300)}; put git on PATH`);
  }
  return dir;
}
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const OPTIONS = [{ id: 'approve', label: 'Push it', decision: 'allow' }, { id: 'decline', label: 'Hold the push', decision: 'deny' }];
export async function seedAuthorityAsk(w: World, subject: string): Promise<string> {
  const cwd = worktree(w);
  mkdirSync(w.root, { recursive: true });
  const now = Date.now();
  const session = randomUUID();
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: () => now });
  try {
    const asks = withDeclared(withPlans(await openAsks({ record, now: () => now, deliver: () => undefined })));
    await record.append({ writer: 'hook', actor: 'you', scope: 'you', session, project: 'shop', agent: 'claude-code' }, { v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: cwd, branch: 'main', thread: session } });
    const core: Connection = { writer: 'core', actor: 'you', scope: 'you', session, project: 'shop' };
    const kind: AskKind = 'authority';
    return await asks.raise(core, askSources().find((row) => row.kind === kind)!.source, {
      kind, question: `Push ${subject} to origin?`, options: structuredClone(OPTIONS), recommended: null, deadline: now + 24 * HOUR,
      fallback: 'you', default: 'decline', provisional: false, owner: 'you', key: sha256(`authority:${subject}`),
      pinned_to: { kind: 'evidence', ref: sha256(subject) },
    });
  } finally {
    await record.close();
  }
}
const CLOSING = new Set(['ask.answered', 'ask.defaulted', 'ask.escalated', 'ask.cancelled', 'ask.superseded', 'ask.moot']);
const counted = (all: readonly Ev[], handle: string): Ev[] => all.filter((e) => (CLOSING.has(e.kind) && e.subject === handle) || ((e.kind === 'decision.created' || e.kind === 'decision.applied') && e.data.ask === handle));
export async function expectOpen(hub: Hub, handle: string, how: string): Promise<void> {
  const found = counted(await events(hub), handle).map((e) => `${e.kind} ${e.id}`);
  expect(found.length, `ask ${handle} (${how}) counted: the ask must stay open and no decision be saved, and the record holds ${found.join(', ')}`).toBe(0);
}
export async function expectCountedOnce(hub: Hub, handle: string, option: string, how: string): Promise<void> {
  const found = counted(await events(hub), handle);
  expect(found.filter((e) => e.kind === 'ask.answered').map((e) => [e.data.answer, e.data.via, e.data.verified]), `ask ${handle} (${how}) is answered exactly once, with ${option}, from deep inbox answer`).toEqual([[option, 'inbox', true]]);
  expect(found.filter((e) => e.kind === 'decision.created').length, `ask ${handle} (${how}) saves exactly one decision`).toBe(1);
}

export async function plantedFailure(scenario: () => Promise<void>): Promise<string> {
  try {
    await scenario();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/^(BLOCKED|INCONCLUSIVE)\b/.test(message)) throw error;
    return message;
  }
  return '';
}
