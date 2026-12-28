import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openRecord } from '../../../packages/record/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const RECORD_EVENTS = 100_000;

export type Line = Record<string, any>;

const parse = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1575r-'));
  made.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function base32(value: bigint, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) {
    s = CROCKFORD[Number(value & 31n)] + s;
    value >>= 5n;
  }
  return s;
}
export function ulid(ms = Date.now()): string {
  return base32(BigInt(ms), 10) + base32(BigInt(`0x${randomBytes(10).toString('hex')}`), 16);
}
let seqCounter = 0n;
function nextSeq(ms = Date.now()): string {
  seqCounter = (seqCounter + 1n) % 1_000_000n;
  return (BigInt(ms) * 1_000_000n + seqCounter).toString();
}

export function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  return env;
}

export async function seedRecord(root: string): Promise<number> {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const first = Date.now() - 3 * 86_400_000;
  let now = first;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const conn = (session: string) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  let count = 0;
  for (let s = 0; s < RECORD_EVENTS / 100; s++) {
    let at = first + s * 200_000;
    const session = ulid(at);
    now = at;
    const pending: Promise<unknown>[] = [];
    pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: session } }));
    for (let t = 0; t < 9; t++) {
      at += 1000;
      pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'user.ask', ts: at, seq: nextSeq(at), data: { msg: t, text: 'run the tests and fix what fails', tasks: [], from: 'person' } }));
      for (let k = 0; k < 9; k++) {
        at += 1000;
        pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: k % 2 === 0 ? 'tool.before' : 'tool.after', ts: at, seq: nextSeq(at), data: { kind: 'shell', paths: [], command: `npm test -- src/${k}.test.ts` } }));
      }
      at += 1000;
      pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: nextSeq(at), data: { turn: t + 1, did_work: true } }));
    }
    count += pending.length;
    await Promise.all(pending);
  }
  await record.close();
  return count;
}

export interface Hub { child: ChildProcess; pid: number; socket: string; root: string; stderr(): string }
export async function startHub(home: string): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} isn't built: run npm run build --workspaces in this checkout first`);
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let err = '';
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err += d; });
  const ready = await new Promise<Line | undefined>((done) => {
    // deadline: a hub opening a record of 100,000 events in a fresh home; one that isn't ready by then is BLOCKED
    const timer = setTimeout(() => done(undefined), 180_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      const nl = out.indexOf('\n');
      if (nl >= 0) {
        clearTimeout(timer);
        done(parse(out.slice(0, nl)));
      }
    });
    child.once('exit', () => {
      clearTimeout(timer);
      done(undefined);
    });
  });
  if (!ready || ready.ready !== true || typeof ready.socket !== 'string') {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    throw Error(`BLOCKED: the hub didn't start: ${JSON.stringify(ready ?? null)}; stderr: ${err.slice(0, 2000)}`);
  }
  return { child, pid: child.pid!, socket: ready.socket, root: join(home, '.deepbuild'), stderr: () => err };
}
export function stopHub(hub: Hub): Promise<void> {
  if (hub.child.exitCode !== null || hub.child.signalCode !== null) return Promise.resolve();
  return new Promise((done) => {
    // deadline: a hub still running 15 s after SIGTERM is killed by its PID
    const kill = setTimeout(() => hub.child.kill('SIGKILL'), 15_000);
    hub.child.once('exit', () => {
      clearTimeout(kill);
      done();
    });
    hub.child.kill('SIGTERM');
  });
}
export const appToken = (root: string): string => readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim();

export interface Received { at: number; json: Line | undefined }
export class Conn {
  readonly received: Received[] = [];
  ended = false;
  failure: string | undefined;
  private buffer = '';
  private ids = 0;
  private readonly wakers = new Set<() => void>();
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      const at = performance.now();
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        this.received.push({ at, json: parse(this.buffer.slice(0, i)) });
        this.buffer = this.buffer.slice(i + 1);
      }
      this.wake();
    });
    sock.on('error', (error: NodeJS.ErrnoException) => {
      this.failure = error.code ?? error.message;
      this.wake();
    });
    sock.on('close', () => {
      this.ended = true;
      this.wake();
    });
  }
  private wake(): void {
    for (const w of [...this.wakers]) w();
  }
  static async open(path: string): Promise<Conn> {
    const conn = new Conn(net.connect(path));
    // deadline: the hub hello on a fresh connection; none within 10 s is BLOCKED
    const hello = await conn.seek((line) => typeof line.hello === 'string', 0, 10_000);
    if (!hello) {
      conn.close();
      throw Error(`BLOCKED: no hello from the hub at ${path}${conn.failure ? ` (${conn.failure})` : ''}`);
    }
    return conn;
  }
  static async asApp(path: string, token: string): Promise<Conn> {
    const conn = await Conn.open(path);
    const from = conn.received.length;
    conn.send({ v: 1, hello: 'app', token });
    // deadline: the hub answer to the app hello; none within 10 s is BLOCKED
    const reply = await conn.seek((line) => 'role' in line || 'error' in line, from, 10_000);
    if (reply?.json?.role !== 'app') throw Error(`BLOCKED: the hub refused the app hello: ${JSON.stringify(reply?.json ?? null)}`);
    return conn;
  }
  write(text: string): number {
    const at = performance.now();
    this.sock.write(text);
    return at;
  }
  send(message: unknown): number {
    return this.write(`${JSON.stringify(message)}\n`);
  }
  seek(match: (line: Line) => boolean, from: number, timeoutMs: number): Promise<Received | undefined> {
    let at = from;
    return new Promise((resolve) => {
      const check = (): void => {
        for (; at < this.received.length; at++) {
          const r = this.received[at]!;
          if (r.json && match(r.json)) return finish(r);
        }
        if (this.ended || this.failure) finish(undefined);
      };
      const finish = (r: Received | undefined): void => {
        clearTimeout(timer);
        this.wakers.delete(check);
        resolve(r);
      };
      // deadline: bounds one wait for a line from the hub; a line that never comes reads undefined to the caller
      const timer = setTimeout(() => finish(undefined), timeoutMs);
      this.wakers.add(check);
      check();
    });
  }
  // deadline: one call reply, such as an events.read page of a 100,000-event record; none within 60 s is BLOCKED
  async call(method: string, params: unknown, timeoutMs = 60_000): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    const from = this.received.length;
    this.send({ v: 1, id, method, params });
    const reply = await this.seek((line) => line.id === id && ('result' in line || 'error' in line), from, timeoutMs);
    if (!reply?.json) throw Error(`BLOCKED: no reply to ${method} within ${timeoutMs} ms`);
    return reply.json;
  }
  close(): void {
    this.sock.destroy();
  }
}

export async function logEnd(conn: Conn): Promise<number> {
  let after = 0;
  for (;;) {
    const reply = await conn.call('events.read', { after, limit: 1000 });
    if ('error' in reply) throw Error(`BLOCKED: events.read refused: ${JSON.stringify(reply.error)}`);
    const events = reply.result.events as Line[];
    if (!events.length) return after;
    after = events[events.length - 1]!.log_pos as number;
  }
}

export interface Cold { started: Promise<boolean>; done: Promise<boolean>; replaying(): boolean; frames(): number; last(): number; why(): string; close(): void }
export function coldReader(path: string, token: string, head: number): Cold {
  const sock = net.connect(path);
  let phase = 0;
  let carry = '';
  let frames = 0;
  let last = 0;
  let finished = false;
  let why = '';
  let begin: (ok: boolean) => void = () => undefined;
  let end: (ok: boolean) => void = () => undefined;
  const started = new Promise<boolean>((resolve) => { begin = resolve; });
  const done = new Promise<boolean>((resolve) => { end = resolve; });
  const stop = (ok: boolean, reason: string): void => {
    if (finished) return;
    finished = true;
    why = reason;
    clearTimeout(timer);
    begin(ok && last > 0);
    end(ok);
  };
  // deadline: bounds one replay of the record from 0; a replay not over by then ends the run BLOCKED
  const timer = setTimeout(() => stop(false, `the cold reader's replay hadn't reached log_pos ${head} within 600 s (at ${last}, ${frames} frames)`), 600_000);
  sock.setEncoding('utf8');
  sock.on('data', (chunk: string) => {
    const text = carry + chunk;
    const nl = text.lastIndexOf('\n');
    if (nl < 0) {
      carry = text;
      return;
    }
    carry = text.slice(nl + 1);
    for (const line of text.slice(0, nl).split('\n')) {
      if (phase === 0) {
        if (line.includes('"hello"')) {
          phase = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'app', token })}\n`);
        }
        continue;
      }
      if (phase === 1) {
        if (line.includes('"role"')) {
          phase = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 'cold', method: 'stream.subscribe', params: { after: 0 } })}\n`);
        } else if (line.includes('"error"')) stop(false, `the hub refused the cold reader's hello: ${line.slice(0, 500)}`);
        continue;
      }
      if (line.includes('"event":')) {
        frames++;
        const m = /"log_pos":(\d+)/.exec(line);
        if (m) last = Number(m[1]);
        if (last > 0) begin(true);
      } else if (line.includes('"error"')) stop(false, `the cold reader was refused or cut off: ${line.slice(0, 500)}`);
    }
    if (last >= head) stop(true, '');
  });
  sock.on('error', (error: NodeJS.ErrnoException) => stop(false, `the cold reader's socket failed: ${error.code ?? error.message}`));
  sock.on('close', () => stop(false, `the hub closed the cold reader's connection at log_pos ${last}`));
  return { started, done, replaying: () => !finished, frames: () => frames, last: () => last, why: () => why, close: () => sock.destroy() };
}

export interface Session { id: string; cwd: string; transcript: string }
export function newSession(home: string): Session {
  const id = randomUUID();
  const cwd = join(tempDir(), 'work');
  mkdirSync(cwd, { recursive: true });
  const transcript = join(home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: id, cwd, message: { role: 'user', content: 'start' } })}\n`);
  return { id, cwd, transcript };
}
let calls = 0;
function preToolUse(s: Session): Line {
  return {
    v: 1, agent: 'claude-code', event: 'PreToolUse', seq: nextSeq(), id: ulid(), matched: [], pid: process.pid, ppid: process.ppid,
    payload: { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: 'PreToolUse', permission_mode: 'default', tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `call_${++calls}` },
  };
}

export interface Delivered { writtenAt: number; frameAt: number; coldFrames: number }
export async function hookToFrame(path: string, live: Conn, sub: string, s: Session, cold: Cold): Promise<Delivered> {
  const request = preToolUse(s);
  const hook = await Conn.open(path);
  const from = live.received.length;
  const coldFrames = cold.frames();
  const writtenAt = hook.send(request);
  // deadline: a live frame held behind a whole replay of the record, as on the merge base, still arrives within 300 s; none is BLOCKED
  const frame = await live.seek((line) => line.id === sub && line.event?.id === request.id, from, 300_000);
  hook.close();
  if (!frame) throw Error(`BLOCKED: the live reader got no frame for hook ${request.id} within 300 s`);
  return { writtenAt, frameAt: frame.at, coldFrames };
}

export const p95 = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!;
};
