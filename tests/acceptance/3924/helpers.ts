import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const CUT_SET_UP = { cutAfter: Number.MAX_SAFE_INTEGER };

export type Line = Record<string, unknown>;
export const isLine = (value: unknown): value is Line => typeof value === 'object' && value !== null && !Array.isArray(value);
function parseLine(raw: string): Line {
  try {
    const value: unknown = JSON.parse(raw);
    return isLine(value) ? value : { unparsed: raw };
  } catch {
    return { unparsed: raw };
  }
}

export interface Home { tmp: string; home: string; root: string }
const made: string[] = [];
export function makeHome(): Home {
  const tmp = realpathSync(mkdtempSync('/tmp/dh3924-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  mkdirSync(home);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, '#!/bin/sh\nexit 1\n');
  chmodSync(confirm, 0o755);
  return { tmp, home, root: join(home, '.deepbuild') };
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
function childEnv(h: Home, vfs: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('GIT_') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = h.home;
  env.XDG_CONFIG_HOME = join(h.home, '.config');
  env.XDG_CACHE_HOME = join(h.home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  env.TZ = 'UTC';
  env.DEEP_HUB_TEST_CONFIRM = join(h.tmp, 'confirm');
  if (vfs) env.DEEP_HUB_TEST_VFS = JSON.stringify(CUT_SET_UP);
  return env;
}

const owned = new Map<number, Promise<void>>();
const conns = new Set<Conn>();
function signal(pid: number, name: NodeJS.Signals): boolean {
  try {
    process.kill(pid, name);
    return true;
  } catch {
    return false;
  }
}
export async function cleanup(): Promise<void> {
  for (const conn of conns) conn.close();
  conns.clear();
  for (const [pid, exit] of owned) {
    signal(pid, 'SIGKILL');
    await exit;
  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Hub { pid: number; socket: string; root: string; exit: Promise<void> }
export async function startHub(h: Home, vfs: boolean): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: h.tmp, env: childEnv(h, vfs), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const exit = new Promise<void>((done) => {
    child.on('exit', () => done());
    child.on('error', () => done());
  });
  if (child.pid !== undefined) owned.set(child.pid, exit);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { out += text; });
  const ready = await new Promise<Line | undefined>((done) => {
    let first = '';
    // deadline: a hub that neither gets ready nor ends fails its test instead of hanging the file.
    const timer = setTimeout(() => done(undefined), 240_000);
    child.stdout!.setEncoding('utf8').on('data', (text: string) => {
      out += text;
      first += text;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      done(parseLine(first.slice(0, first.indexOf('\n'))));
    });
    void exit.then(() => {
      clearTimeout(timer);
      done(undefined);
    });
  });
  if (child.pid === undefined || ready?.ready !== true || typeof ready.socket !== 'string') {
    throw Error(`BLOCKED: the hub didn't start (deep hub run, HOME ${h.home}${vfs ? ', under the test VFS' : ''}): ${out.slice(0, 2000)}`);
  }
  return { pid: child.pid, socket: ready.socket, root: h.root, exit };
}
export async function cutPower(hub: Hub): Promise<void> {
  signal(hub.pid, 'SIGKILL');
  await hub.exit;
  owned.delete(hub.pid);
}
export async function stopClean(hub: Hub): Promise<void> {
  if (signal(hub.pid, 'SIGTERM')) {
    // deadline: a hub that ignores its stop is killed by its PID instead of hanging the file.
    const timer = setTimeout(() => signal(hub.pid, 'SIGKILL'), 60_000);
    await hub.exit;
    clearTimeout(timer);
  }
  owned.delete(hub.pid);
}

export class Conn {
  readonly received: Line[] = [];
  ended = false;
  private buffer = '';
  private readonly wakers = new Set<() => void>();
  private ids = 0;
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let nl = this.buffer.indexOf('\n'); nl >= 0; nl = this.buffer.indexOf('\n')) {
        this.received.push(parseLine(this.buffer.slice(0, nl)));
        this.buffer = this.buffer.slice(nl + 1);
      }
      for (const wake of [...this.wakers]) wake();
    });
    const end = (): void => {
      this.ended = true;
      for (const wake of [...this.wakers]) wake();
    };
    sock.on('error', end);
    sock.on('close', end);
  }
  static async open(path: string): Promise<Conn> {
    const conn = new Conn(net.connect(path));
    conns.add(conn);
    if (!(await conn.seek(() => true, 0))) throw Error(`BLOCKED: no hello line from the hub at ${path}`);
    return conn;
  }
  send(message: unknown): void {
    this.sock.write(`${JSON.stringify(message)}\n`);
  }
  seek(match: (line: Line) => boolean, from: number): Promise<Line | undefined> {
    return new Promise((settle) => {
      const done = (found: Line | undefined): void => {
        clearTimeout(timer);
        this.wakers.delete(check);
        settle(found);
      };
      const check = (): void => {
        const found = this.received.slice(from).find(match);
        if (found) done(found);
        else if (this.ended) done(undefined);
      };
      // deadline: a hub that never sends the line ends the wait instead of hanging the test.
      const timer = setTimeout(() => done(undefined), 60_000);
      this.wakers.add(check);
      check();
    });
  }
  async ask(method: string, params: Line): Promise<{ id: string; reply: Line }> {
    const id = `${method}#${++this.ids}`;
    const from = this.received.length;
    this.send({ v: 1, id, method, params });
    const reply = await this.seek((line) => line.id === id && ('result' in line || 'error' in line), from);
    if (!reply) throw Error(`BLOCKED: the hub gave no reply to ${method}`);
    return { id, reply };
  }
  async closed(): Promise<void> {
    await this.seek(() => false, this.received.length);
  }
  close(): void {
    this.sock.destroy();
  }
}
function resultOf(reply: Line, what: string): Line {
  if (!isLine(reply.result)) throw Error(`BLOCKED: the hub refused ${what}: ${JSON.stringify(reply)}`);
  return reply.result;
}
export async function openAs(hub: Hub, role: 'app' | 'cli'): Promise<Conn> {
  const conn = await Conn.open(hub.socket);
  conn.send({ v: 1, hello: role, token: readFileSync(role === 'app' ? join(hub.root, 'app', 'hub.token') : join(hub.root, 'control.token'), 'utf8').trim() });
  const line = await conn.seek((l) => 'role' in l || 'error' in l, 1);
  if (line?.role !== role) throw Error(`BLOCKED: the hub refused the ${role} hello: ${JSON.stringify(line)}`);
  return conn;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function base32(value: bigint, length: number): string {
  let text = '';
  for (let i = 0; i < length; i++) {
    text = CROCKFORD[Number(value & 31n)] + text;
    value >>= 5n;
  }
  return text;
}
const ulid = (): string => base32(BigInt(Date.now()), 10) + base32(BigInt(`0x${randomBytes(10).toString('hex')}`), 16);
let seqCounter = 0n;
function nextSeq(): string {
  seqCounter = (seqCounter + 1n) % 1_000_000n;
  return (BigInt(Date.now()) * 1_000_000n + seqCounter).toString();
}
export interface Session { id: string; cwd: string; transcript: string }
function newSession(h: Home): Session {
  const id = randomUUID();
  const cwd = join(h.tmp, 'work', id.slice(0, 8));
  mkdirSync(cwd, { recursive: true });
  const transcript = join(h.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: id, cwd, message: { role: 'user', content: 'start' } })}\n`);
  return { id, cwd, transcript };
}
let calls = 0;
function payload(s: Session, event: 'SessionStart' | 'PreToolUse'): Line {
  const base: Line = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default' };
  if (event === 'SessionStart') return { ...base, source: 'startup', model: 'claude-haiku-5-5' };
  return { ...base, tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_3924_${++calls}` };
}
async function sendHook(hub: Hub, s: Session, event: 'SessionStart' | 'PreToolUse'): Promise<string> {
  const id = ulid();
  const conn = await Conn.open(hub.socket);
  try {
    conn.send({ v: 1, agent: 'claude-code', event, seq: nextSeq(), id, matched: [], payload: payload(s, event), pid: process.pid, ppid: process.ppid });
    await conn.seek((line) => 'exit' in line || 'error' in line, 1);
    if (!conn.received.slice(1).some((line) => 'ack' in line)) throw Error(`BLOCKED: the hub didn't acknowledge the ${event} hook ${id}: ${JSON.stringify(conn.received.slice(1))}`);
    return id;
  } finally {
    conn.close();
    conns.delete(conn);
  }
}

export interface Frame { id: string; kind: string; log_pos: number }
function frameOf(event: unknown): Frame | undefined {
  return isLine(event) && typeof event.id === 'string' && typeof event.log_pos === 'number' ? { id: event.id, kind: String(event.kind), log_pos: event.log_pos } : undefined;
}
interface Logged extends Frame { session?: string }
export async function logOf(conn: Conn): Promise<Logged[]> {
  const out: Logged[] = [];
  for (let after = 0; ;) {
    const page = resultOf((await conn.ask('events.read', { after, limit: 1000 })).reply, 'events.read');
    const events = Array.isArray(page.events) ? (page.events as unknown[]) : [];
    const read = events.flatMap((event): Logged[] => {
      const frame = frameOf(event);
      return frame ? [{ ...frame, ...(isLine(event) && typeof event.session === 'string' ? { session: event.session } : {}) }] : [];
    });
    const last = read[read.length - 1];
    if (!last) return out;
    out.push(...read);
    after = last.log_pos;
  }
}
async function madeDurable(cli: Conn): Promise<void> {
  await logOf(cli);
  resultOf((await cli.ask('test.load', { verdicts: 1, checkpoint: false })).reply, 'test.load, the test VFS hub\'s one verdict in its own synchronous=FULL commit');
}

export interface Stream { id: string; reply: Line; from: number }
export async function subscribe(conn: Conn, after: number, session: string): Promise<Stream> {
  const from = conn.received.length;
  const { id, reply } = await conn.ask('stream.subscribe', { after, scope: { kind: 'session', session } });
  return { id, reply, from };
}
export function answered(reply: Line): { subscribed: boolean; snapshot: boolean } {
  const result = isLine(reply.result) ? reply.result : {};
  return { subscribed: result.subscribed === true, snapshot: result.snapshot === true };
}

export interface Consumer { session: Session; scope: string; first: Frame; conn: Conn; from: number }
export async function consume(hub: Hub, h: Home): Promise<Consumer> {
  const session = newSession(h);
  const cli = await openAs(hub, 'cli');
  const conn = await openAs(hub, 'app');
  const started = await sendHook(hub, session, 'SessionStart');
  await madeDurable(cli);
  const first = (await logOf(cli)).find((event) => event.id === started);
  if (!first || first.session === undefined) throw Error(`BLOCKED: after a synchronous=FULL commit events.read doesn't hold the session's start ${started} with its session`);
  const live = await subscribe(conn, 0, first.session);
  if (!answered(live.reply).subscribed) throw Error(`BLOCKED: the hub didn't subscribe a consumer scoped to session ${first.session} after 0: ${JSON.stringify(live.reply)}`);
  await sendHook(hub, session, 'PreToolUse');
  await logOf(cli);
  const replay = await subscribe(conn, 0, first.session);
  if (!answered(replay.reply).subscribed) throw Error(`BLOCKED: the hub didn't subscribe a consumer scoped to session ${first.session} after 0 a second time: ${JSON.stringify(replay.reply)}`);
  await conn.seek((line) => line.id === replay.id && typeof line.caught_up === 'number', replay.from);
  return { session, scope: first.session, first: { id: first.id, kind: first.kind, log_pos: first.log_pos }, conn, from: live.from };
}

export interface Held { session: Session; scope: string; first: Frame; frames: Frame[]; cursor: number }
export async function heldAtEnd(c: Consumer): Promise<Held> {
  await c.conn.closed();
  const byId = new Map<string, Frame>();
  for (const line of c.conn.received.slice(c.from)) {
    const frame = frameOf(line.event);
    if (frame) byId.set(frame.id, frame);
  }
  const frames = [...byId.values()].sort((a, b) => a.log_pos - b.log_pos);
  return { session: c.session, scope: c.scope, first: c.first, frames, cursor: Math.max(0, ...frames.map((frame) => frame.log_pos)) };
}
export const show = (frames: readonly Frame[]): string => frames.map((frame) => `${frame.kind} ${frame.id} at log_pos ${frame.log_pos}`).join(', ') || 'nothing';

export interface Resumed { lost: Frame[]; reply: Line; next: boolean }
export async function resume(hub: Hub, held: Held, after: number): Promise<Resumed> {
  const cli = await openAs(hub, 'cli');
  const conn = await openAs(hub, 'app');
  const kept = new Set((await logOf(cli)).map((event) => event.id));
  const lost = [held.first, ...held.frames.filter((frame) => frame.id !== held.first.id)].filter((frame) => frame.log_pos <= after && !kept.has(frame.id));
  const stream = await subscribe(conn, after, held.scope);
  if (!answered(stream.reply).subscribed) return { lost, reply: stream.reply, next: false };
  const later = await sendHook(hub, held.session, 'PreToolUse');
  await madeDurable(cli);
  const frame = await conn.seek((line) => line.id === stream.id && frameOf(line.event)?.id === later, stream.from);
  return { lost, reply: stream.reply, next: frame !== undefined };
}
