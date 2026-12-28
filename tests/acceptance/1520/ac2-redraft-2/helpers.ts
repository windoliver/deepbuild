import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const MARKER = 'dl1520b-fixture-check';

export type Line = { [key: string]: any };
const run = promisify(execFile);

export function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: only ever raced against the event a wait is for (a reply, an exit, the next read), so a hang becomes a failure
  const late = new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), Math.max(0, ms)); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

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

export async function waitFor<T>(probe: () => Promise<T | undefined | false> | T | undefined | false, timeoutMs: number, what: string, next: () => Promise<unknown>): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined && value !== false) return value;
    if (Date.now() > end) throw Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await within(next(), end - Date.now());
  }
}

export interface Proc { pid: number; ppid: number; command: string }
export async function processes(): Promise<Proc[]> {
  const { stdout } = await run('/bin/ps', ['-A', '-ww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 64 * 1024 * 1024 });
  return stdout.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m) => m !== null).map((m) => ({ pid: Number(m![1]), ppid: Number(m![2]), command: m![3]! }));
}
export function tree(root: number, all: Proc[]): Proc[] {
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
export interface Held { pid: number; name: string; type: string; line: string }
export async function assertions(): Promise<{ text: string; held: Held[] }> {
  const { stdout: text } = await run('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  const held: Held[] = [];
  for (const line of text.split('\n')) {
    const m = /^\s*pid (\d+)\(([^)]*)\): \[0x[0-9a-fA-F]+\] \S+ (\w+) named:/.exec(line);
    if (m) held.push({ pid: Number(m[1]), name: m[2]!, type: m[3]!, line: line.trim() });
  }
  return { text, held };
}
export interface Sample { at: number; holders: Held[]; caffeinates: Proc[] }
export async function sample(hub: number): Promise<Sample> {
  const all = await processes();
  const mine = tree(hub, all);
  const pids = new Set(mine.map((p) => p.pid));
  const caffeinates = all.filter((p) => isCaffeinate(p.command) && (pids.has(p.pid) || waitsOn(p.command, pids)));
  const ours = new Set([...pids, ...caffeinates.map((p) => p.pid)]);
  const { held } = await assertions();
  return { at: Date.now(), holders: held.filter((h) => h.type === 'PreventUserIdleSystemSleep' && ours.has(h.pid)), caffeinates };
}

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
  const line = await within(ready, 120_000);
  const hub = { pid: child.pid!, root, socket: line?.socket as string, child, exit, stderr: () => err };
  if (!line?.ready) { await stopHub(hub); throw Error(`BLOCKED: the hub didn't start (deep hub run --root ${root}): ${err.slice(0, 2000)}`); }
  return hub;
}
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
const signal = (pid: number, name: NodeJS.Signals): void => { try { process.kill(pid, name); } catch { return; } };
export async function stopHub(hub: Hub): Promise<void> {
  const under = tree(hub.pid, await processes()).filter((p) => p.pid !== hub.pid);
  const pids = new Set(under.map((p) => p.pid));
  const leftovers = [...under, ...(await processes()).filter((p) => isCaffeinate(p.command) && waitsOn(p.command, new Set([hub.pid, ...pids])))]
    .filter((p) => p.command.includes(MARKER) || p.command.includes(hub.root) || isCaffeinate(p.command));
  if (alive(hub.pid)) {
    signal(hub.pid, 'SIGTERM');
    await within(hub.exit, 20_000);
    if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
  }
  let now = new Map<number, string>();
  const survivors = async () => {
    now = new Map((await processes()).map((p) => [p.pid, p.command]));
    return leftovers.every((p) => now.get(p.pid) !== p.command);
  };
  await waitFor(survivors, 5_000, 'the hub\'s leftovers to exit on their own', () => Promise.resolve()).catch(() => undefined);
  for (const p of leftovers) if (now.get(p.pid) === p.command) signal(p.pid, 'SIGKILL');
}

export class Client {
  private buffer = '';
  private lines: Line[] = [];
  private ids = 0;
  private wakers = new Set<() => void>();
  private constructor(private readonly sock: net.Socket) {
    const wake = () => { for (const w of this.wakers) w(); this.wakers.clear(); };
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        try { this.lines.push(JSON.parse(text) as Line); } catch { continue; }
      }
      wake();
    });
    sock.on('error', wake);
    sock.on('close', wake);
  }
  private changed(): Promise<void> { return new Promise((resolve) => this.wakers.add(resolve)); }
  static async open(hub: Hub): Promise<Client> {
    const sock = net.connect(hub.socket);
    await new Promise<void>((resolve, reject) => { sock.once('connect', resolve); sock.once('error', reject); });
    const c = new Client(sock);
    await waitFor(() => c.lines.length > 0, 30_000, "the hub's hello", () => c.changed());
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    await waitFor(() => c.lines.some((l) => l.role === 'cli'), 30_000, 'the cli role', () => c.changed());
    return c;
  }
  async call(method: string, params: unknown = {}, timeoutMs = 60_000): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    const reply = await waitFor(() => this.lines.find((l) => l.id === id), timeoutMs, `the reply to ${method}`, () => this.changed());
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

export async function startCheck(client: Client, cwd: string, check: string, seconds: number, mark?: { file: string; afterSeconds: number }): Promise<string> {
  const signalAt = mark ? `setTimeout(() => require('node:fs').writeFileSync(${JSON.stringify(mark.file)}, ''), ${mark.afterSeconds * 1000}); ` : '';
  const script = `/* ${MARKER} ${check} */ ${signalAt}setTimeout(() => process.exit(0), ${seconds * 1000})`;
  const { run: id } = await client.call('run.start', {
    check, claim: 'claim:01K1520AC2OVERLAP0000000000', commit: '1520152015201520152015201520152015201520', argv: [NODE, '-e', script], cwd,
  }, 180_000);
  return id as string;
}
export function spans(events: Line[], run: string): { started: number | undefined; finished: number | undefined; finishedData: Line | undefined } {
  const started = events.find((e) => e.kind === 'run.started' && (e.subject === run || e.data?.run === run));
  const finished = events.find((e) => e.kind === 'run.finished' && (e.subject === run || e.data?.run === run));
  const ts = (e: Line | undefined) => (e === undefined ? undefined : typeof e.ts === 'number' ? e.ts : Date.parse(String(e.ts)));
  return { started: ts(started), finished: ts(finished), finishedData: finished?.data as Line | undefined };
}
