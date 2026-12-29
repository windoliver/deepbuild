import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Line = { [key: string]: any };
export type Role = 'cli' | 'app';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const COMMIT = 'a'.repeat(40);
const HUB_START_MS = 180_000;
const CALL_MS = 120_000;
const RUN_END_MS = 300_000;

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];
const made: string[] = [];
const owned = new Set<number>();

export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}`);
}

export function bounded<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(`BLOCKED: ${what} did not come within ${ms} ms`)), ms); // deadline: turns a hang into a failure naming what never came
    work.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d3914b-'));
  made.push(dir);
  return dir;
}

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`;
  env.LC_ALL = 'C';
  return env;
}

export interface Hub { pid: number; socket: string; root: string; child: ChildProcess; exit: Promise<void>; stderr(): string }

export async function startHub(dir: string): Promise<Hub> {
  if (!existsSync(CLI)) blocked(`the CLI isn't built at ${CLI.replace(REPO, '')}: run npm ci and npm run build --workspaces`);
  const home = join(dir, 'home');
  const root = join(dir, 'root');
  mkdirSync(home, { recursive: true });
  const child = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: REPO, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await bounded(Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (!out.includes('\n')) return;
        try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); }
      });
    }),
    exit.then(() => undefined),
  ]), HUB_START_MS, 'the ready line of deep hub run --root');
  if (ready?.ready !== true || typeof ready.socket !== 'string') blocked(`deep hub run --root did not start: ${err.slice(-1500) || out.slice(-500) || '(no output)'}`);
  const pid = Number(ready.pid ?? child.pid);
  owned.add(pid);
  return { pid, socket: String(ready.socket), root, child, exit, stderr: () => err };
}

export async function stopAll(): Promise<void> {
  for (const pid of owned) {
    try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Reply { result?: Line; error?: Line }
export interface Ev { id: string; kind: string; log_pos: number; subject?: string; data: Line }

export class Conn {
  private buffer = '';
  private n = 0;
  private readonly pending = new Map<number, (reply: Reply) => void>();
  private readonly streams = new Map<number, (e: Ev) => void>();
  private constructor(private readonly sock: net.Socket, readonly role: Role) {}

  static open(hub: Hub, role: Role): Promise<Conn> {
    const file = role === 'app' ? join(hub.root, 'app', 'hub.token') : join(hub.root, 'control.token');
    if (!existsSync(file)) blocked(`the hub wrote no ${role} token at ${file.replace(hub.root, '<root>')}`);
    const token = readFileSync(file, 'utf8').trim();
    const sock = net.connect(hub.socket);
    const conn = new Conn(sock, role);
    return bounded(new Promise<Conn>((resolve, reject) => {
      let greeted = false;
      let named = false;
      sock.setEncoding('utf8');
      sock.on('error', reject);
      sock.on('data', (chunk: string) => {
        conn.buffer += chunk;
        for (let i = conn.buffer.indexOf('\n'); i >= 0; i = conn.buffer.indexOf('\n')) {
          const raw = conn.buffer.slice(0, i);
          conn.buffer = conn.buffer.slice(i + 1);
          let line: Line;
          try { line = JSON.parse(raw) as Line; } catch { continue; }
          if (!greeted) { greeted = true; sock.write(`${JSON.stringify({ v: 1, hello: role, token })}\n`); continue; }
          if (!named) {
            if (line.role === role) { named = true; resolve(conn); } else reject(Error(`BLOCKED: the hub refused the ${role} hello on its own ${role} token: ${JSON.stringify(line)}`));
            continue;
          }
          conn.take(line);
        }
      });
    }), CALL_MS, `the ${role} hello`);
  }

  private take(line: Line): void {
    if (typeof line.id !== 'number') return;
    if (line.event !== undefined && this.streams.has(line.id)) {
      this.streams.get(line.id)!((typeof line.event === 'string' ? JSON.parse(line.event) : line.event) as Ev);
      return;
    }
    const done = this.pending.get(line.id);
    if (!done) return;
    this.pending.delete(line.id);
    done(line.error ? { error: line.error as Line } : { result: (line.result ?? {}) as Line });
  }

  send(method: string, params: Line): Promise<Reply> {
    const id = ++this.n;
    return bounded(new Promise<Reply>((done) => {
      this.pending.set(id, done);
      this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    }), CALL_MS, `the hub's reply to ${method} on the ${this.role} connection`);
  }

  async subscribe(each: (e: Ev) => void): Promise<void> {
    this.streams.set(this.n + 1, each);
    const reply = await this.send('stream.subscribe', { after: 0 });
    if (reply.result?.subscribed !== true) blocked(`the app's stream.subscribe was not served: ${JSON.stringify(reply)}`);
  }

  close(): void { this.sock.destroy(); }
}

export class Feed {
  readonly events: Ev[] = [];
  private readonly waiters = new Set<() => void>();
  private constructor(private readonly conn: Conn) {}

  static async open(hub: Hub): Promise<Feed> {
    const feed = new Feed(await Conn.open(hub, 'app'));
    await feed.conn.subscribe((e) => {
      feed.events.push(e);
      for (const wake of [...feed.waiters]) wake();
    });
    return feed;
  }

  ended(run: string): Promise<Ev> {
    let wake: () => void = () => undefined;
    const found = new Promise<Ev>((resolve) => {
      wake = () => {
        const hit = this.events.find((e) => e.kind === 'run.finished' && (e.subject === run || e.data?.run === run));
        if (!hit) return;
        this.waiters.delete(wake);
        resolve(hit);
      };
      this.waiters.add(wake);
      wake();
    });
    return bounded(found, RUN_END_MS, `run.finished of ${run}`).finally(() => this.waiters.delete(wake));
  }

  startedFor(check: string): Ev[] {
    return this.events.filter((e) => e.kind === 'run.started' && e.data?.check === check);
  }

  close(): void { this.conn.close(); }
}

export type Field = 'outside' | 'command' | 'both';

export interface Outcome {
  reply: Reply;
  started: Ev[];
  marks: { argv: boolean; command: boolean };
}

const writes = (file: string): string => `echo ran > '${file}'`;

export async function probe(hub: Hub, feed: Feed, role: Role, field: Field): Promise<Outcome> {
  const work = join(dirname(hub.root), `work-${role}-${field}-${randomBytes(3).toString('hex')}`);
  mkdirSync(work, { recursive: true });
  const outsideDir = join(dirname(hub.root), `outside-${role}-${field}`);
  mkdirSync(outsideDir, { recursive: true });
  const argvMark = join(work, 'argv-ran');
  const commandMark = join(outsideDir, 'command-ran');
  const controlMark = join(work, 'control-ran');
  const conn = await Conn.open(hub, role);
  try {
    const plain = (check: string, mark: string): Line => ({
      check, claim: `claim:01JX${randomBytes(8).toString('hex').toUpperCase()}`, commit: COMMIT, argv: ['/bin/sh', '-c', writes(mark)], cwd: work,
    });
    const check = `probe-${role}-${field}`;
    const extra: Line = field === 'outside' ? { outside: true } : field === 'command' ? { command: writes(commandMark) } : { command: writes(commandMark), outside: true };
    const reply = await conn.send('run.start', { ...plain(check, argvMark), ...extra });
    const control = await conn.send('run.start', plain(`control-${role}-${field}`, controlMark));
    if (typeof control.result?.run !== 'string') blocked(`a plain run.start on the ${role} connection, the same params without ${field}, did not start: ${JSON.stringify(control)}`);
    await feed.ended(String(control.result.run));
    if (!existsSync(controlMark)) blocked(`the plain run on the ${role} connection ended without writing its mark, so a missing mark would prove nothing`);
    if (typeof reply.result?.run === 'string') await feed.ended(String(reply.result.run)).catch(() => undefined);
    return { reply, started: feed.startedFor(check), marks: { argv: existsSync(argvMark), command: existsSync(commandMark) } };
  } finally {
    conn.close();
  }
}
