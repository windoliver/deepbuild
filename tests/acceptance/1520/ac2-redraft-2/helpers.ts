// Test-side tools for #1520 AC2 (README): a temp HOME and hub root, the hub as a process (`deep hub run --root`), a
// small client for its line protocol (cli role: run.start, events.read), and read-only views of the machine: the
// process table (`ps`) and `pmset -g assertions`. Adapted from tests/acceptance/1106/helpers.ts; this suite keeps its
// own copy.
//
// Safety: nothing here changes a setting or sleeps the Mac; `pmset` is only ever run with `-g` (read). Only
// assertions held by the hub's own process tree, or by a `caffeinate` waiting on a PID in that tree (`-w <pid>`), are
// ever counted; other processes' assertions are never counted, touched or stopped. Every process stopped is one this
// suite started (the hub), or a descendant of it whose command line carries this suite's marker or is a caffeinate
// tied to the hub, and only by PID. Folders are under /tmp/dl1520b-* and removed afterwards.

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
/** Carried in every fixture check's command line, so only this suite's runs are ever stopped by it. */
export const MARKER = 'dl1520b-fixture-check';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('CODEX')) delete process.env[key];
const made: string[] = [];
let HOME: string | undefined;
export function home(): string {
  if (!HOME || !existsSync(HOME)) {
    HOME = realpathSync(mkdtempSync('/tmp/dl1520b-home-'));
    made.push(HOME);
    process.env.HOME = HOME;
  }
  return HOME;
}
export function tempDir(): string {
  home();
  const dir = realpathSync(mkdtempSync('/tmp/dl1520b-'));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

export async function waitFor<T>(probe: () => Promise<T | undefined | false> | T | undefined | false, timeoutMs: number, what: string): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined && value !== false) return value;
    if (Date.now() > deadline) throw Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await sleep(100);
  }
}

// ---- The machine, read only.
export interface Proc { pid: number; ppid: number; command: string }
export function processes(): Proc[] {
  const out = execFileSync('/bin/ps', ['-A', '-ww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 64 * 1024 * 1024 });
  return out.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m) => m !== null).map((m) => ({ pid: Number(m![1]), ppid: Number(m![2]), command: m![3]! }));
}
/** The hub's process and every process under it. */
export function tree(root: number, all: Proc[] = processes()): Proc[] {
  const found = new Map<number, Proc>();
  const self = all.find((p) => p.pid === root);
  if (self) found.set(root, self);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of all) if (!found.has(p.pid) && found.has(p.ppid)) { found.set(p.pid, p); grew = true; }
  }
  return [...found.values()];
}
const isCaffeinate = (command: string) => /(^|\/)caffeinate(\s|$)/.test(command.split(/\s+/)[0] ?? '');
/** A caffeinate waiting on one of these PIDs (`-w <pid>`, `-w<pid>` or inside a flag group such as `-iw <pid>`). */
function waitsOn(command: string, pids: Set<number>): boolean {
  const words = command.split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    const w = words[i]!;
    const glued = /^-[a-zA-Z]*w(\d+)$/.exec(w);
    if (glued && pids.has(Number(glued[1]))) return true;
    if (/^-[a-zA-Z]*w$/.test(w) && pids.has(Number(words[i + 1]))) return true;
  }
  return false;
}
/** One assertion `pmset -g assertions` lists under "Listed by owning process". */
export interface Held { pid: number; name: string; type: string; line: string }
export function assertions(): { text: string; held: Held[] } {
  const text = execFileSync('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  const held: Held[] = [];
  for (const line of text.split('\n')) {
    const m = /^\s*pid (\d+)\(([^)]*)\): \[0x[0-9a-fA-F]+\] \S+ (\w+) named:/.exec(line);
    if (m) held.push({ pid: Number(m[1]), name: m[2]!, type: m[3]!, line: line.trim() });
  }
  return { text, held };
}
/** What the hub holds at one moment: its own processes' idle-sleep assertions, and the caffeinates tied to it. */
export interface Sample { at: number; holders: Held[]; caffeinates: Proc[] }
export function sample(hub: number): Sample {
  const all = processes();
  const mine = tree(hub, all);
  const pids = new Set(mine.map((p) => p.pid));
  const caffeinates = all.filter((p) => isCaffeinate(p.command) && (pids.has(p.pid) || waitsOn(p.command, pids)));
  const ours = new Set([...pids, ...caffeinates.map((p) => p.pid)]);
  const { held } = assertions();
  return { at: Date.now(), holders: held.filter((h) => h.type === 'PreventUserIdleSystemSleep' && ours.has(h.pid)), caffeinates };
}

// ---- The hub.
export interface Hub { pid: number; root: string; socket: string; child: ChildProcess; exit: Promise<unknown>; stderr(): string }
export async function startHub(root: string): Promise<Hub> {
  mkdirSync(root, { recursive: true });
  const child = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: root, env: { ...process.env, HOME: home(), LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise((resolve) => child.on('exit', resolve));
  const ready = new Promise<Line | undefined>((resolve) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); } }
    });
    void exit.then(() => resolve(undefined));
  });
  const line = await Promise.race([ready, sleep(120_000).then(() => undefined)]);
  const hub = { pid: child.pid!, root, socket: line?.socket as string, child, exit, stderr: () => err };
  if (!line?.ready) { await stopHub(hub); throw Error(`BLOCKED: the hub didn't start (deep hub run --root ${root}): ${err.slice(0, 2000)}`); }
  return hub;
}
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
/** Stops the hub by its PID, then any of its descendants this suite can name as its own, by PID. */
export async function stopHub(hub: Hub): Promise<void> {
  const under = tree(hub.pid).filter((p) => p.pid !== hub.pid);
  const pids = new Set(under.map((p) => p.pid));
  const leftovers = [...under, ...processes().filter((p) => isCaffeinate(p.command) && waitsOn(p.command, new Set([hub.pid, ...pids])))]
    .filter((p) => p.command.includes(MARKER) || p.command.includes(hub.root) || isCaffeinate(p.command));
  if (alive(hub.pid)) {
    try { process.kill(hub.pid, 'SIGTERM'); } catch { /* gone */ }
    await Promise.race([hub.exit, sleep(20_000)]);
    if (alive(hub.pid)) try { process.kill(hub.pid, 'SIGKILL'); } catch { /* gone */ }
  }
  await sleep(1000);
  const now = new Map(processes().map((p) => [p.pid, p.command]));
  for (const p of leftovers) if (now.get(p.pid) === p.command) try { process.kill(p.pid, 'SIGKILL'); } catch { /* gone */ }
}

/** A client of the hub's line protocol with the cli role. */
export class Client {
  private buffer = '';
  private lines: Line[] = [];
  private ids = 0;
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        try { this.lines.push(JSON.parse(this.buffer.slice(0, i)) as Line); } catch { /* not a line of ours */ }
        this.buffer = this.buffer.slice(i + 1);
      }
    });
    sock.on('error', () => undefined);
  }
  static async open(hub: Hub): Promise<Client> {
    const sock = net.connect(hub.socket);
    await new Promise<void>((resolve, reject) => { sock.once('connect', resolve); sock.once('error', reject); });
    const c = new Client(sock);
    await waitFor(() => c.lines.length > 0, 30_000, "the hub's hello");
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    await waitFor(() => c.lines.some((l) => l.role === 'cli'), 30_000, 'the cli role');
    return c;
  }
  async call(method: string, params: unknown = {}, timeoutMs = 60_000): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    const reply = await waitFor(() => this.lines.find((l) => l.id === id), timeoutMs, `the reply to ${method}`);
    if ('error' in reply) throw Error(`${method} refused: ${JSON.stringify(reply.error)}`);
    return reply.result as Line;
  }
  async events(): Promise<Line[]> {
    const out: Line[] = [];
    for (let after = 0; ;) {
      const page = await this.call('events.read', { after, limit: 1000 });
      const events = page.events as Line[];
      if (!events.length) break;
      out.push(...events);
      after = events[events.length - 1]!.log_pos as number;
    }
    return out;
  }
  close(): void { this.sock.destroy(); }
}

/** A fixture check: `run.start` of a Node program that runs `seconds` and exits 0, named `check`, for a made-up claim. */
export async function startCheck(client: Client, cwd: string, check: string, seconds: number): Promise<string> {
  const script = `/* ${MARKER} ${check} */ setTimeout(() => process.exit(0), ${seconds * 1000})`;
  const { run } = await client.call('run.start', {
    check, claim: 'claim:01K1520AC2OVERLAP0000000000', commit: '1520152015201520152015201520152015201520', argv: [NODE, '-e', script], cwd,
  }, 180_000);
  return run as string;
}
/** A run's start and finish in the record (ts in ms), once they are there. */
export function spans(events: Line[], run: string): { started: number | undefined; finished: number | undefined; finishedData: Line | undefined } {
  const started = events.find((e) => e.kind === 'run.started' && (e.subject === run || e.data?.run === run));
  const finished = events.find((e) => e.kind === 'run.finished' && (e.subject === run || e.data?.run === run));
  const ts = (e: Line | undefined) => (e === undefined ? undefined : typeof e.ts === 'number' ? e.ts : Date.parse(String(e.ts)));
  return { started: ts(started), finished: ts(finished), finishedData: finished?.data as Line | undefined };
}
