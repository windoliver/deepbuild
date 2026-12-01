import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const LIVE = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-live');
const MINUTE = 60_000;

export const APP_CALLS = ['inbox.read', 'stream.subscribe', 'events.read', 'notifications.report', 'views.shown', 'views.hidden', 'row.read', 'canvas.drawn', 'canvas.user', 'find.read'];

export type Line = Record<string, unknown>;
export const isLine = (value: unknown): value is Line => typeof value === 'object' && value !== null && !Array.isArray(value);
export const blocked = (why: string): never => {
  throw Error(`BLOCKED: ${why}`);
};

const made: string[] = [];
const children = new Set<ChildProcess>();
const closers: (() => void)[] = [];

export async function cleanup(): Promise<void> {
  for (const close of closers.splice(0)) close();
  for (const child of children) {
    if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
      try {
        process.kill(child.pid, 'SIGKILL');
      } catch {
        continue;
      }
    }
  }
  children.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Home { home: string; root: string; socket: string; token: string }
export function makeHome(): Home {
  const tmp = realpathSync(mkdtempSync('/tmp/da34r-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  const token = `stand-in-control-token-${process.pid}-${made.length}`;
  writeFileSync(join(root, 'control.token'), `${token}\n`, { mode: 0o600 });
  return { home, root, socket: join(root, 'hub.sock'), token };
}

export const bus = new EventEmitter();
bus.setMaxListeners(0);

export function waitFor(check: () => boolean, ms: number): Promise<boolean> {
  return new Promise((settle) => {
    const done = (value: boolean): void => {
      clearTimeout(timer);
      bus.off('moved', look);
      settle(value);
    };
    const look = (): void => {
      if (check()) done(true);
    };
    // deadline: a wait whose event never comes ends here and the test judges what it has, instead of hanging the file.
    const timer = setTimeout(() => done(check()), ms);
    bus.on('moved', look);
    look();
  });
}

export interface Event extends Line { id: string; kind: string; log_pos: number }

let minted = 0;
export const idOf = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const runTag = (): string => `${process.pid}-${Date.now()}-${++minted}`;

export function filler(log_pos: number): Event {
  return {
    v: 1, id: idOf('01KB34R0', log_pos), kind: 'tool.before', writer: 'hook', actor: 'you', scope: 'you', agent: 'claude-code',
    session: '01KB34R5000000000000000001', ts: Date.now(), log_pos,
    data: { kind: 'shell', command: 'ls', paths: [] },
  };
}

export function askAt(log_pos: number, question: string): Event {
  return {
    v: 1, id: idOf('01KB34RA', log_pos), kind: 'ask.created', writer: 'core', actor: 'you', scope: 'you',
    session: idOf('01KB34RS', log_pos), ts: Date.now(), log_pos,
    data: {
      kind: 'taste', question,
      options: [{ id: 'blue', label: 'Blue header', decision: 'none' }, { id: 'green', label: 'Green header', decision: 'none' }],
      recommended: 'blue', default: 'blue', deadline: Date.now() + 86_400_000, fallback: 'you', provisional: false, owner: 'you',
    },
  };
}

export const handleOf = (event: Event): string => `ask:${event.id}`;
export const questionOf = (event: Event): string => String((event.data as Line).question);

export interface Served { method: string; params: Line; log_pos: number; start: string; at: number }

export interface TestHub {
  start(): string;
  log(): readonly Event[];
  head(): number;
  served(): readonly Served[];
  append(event: Event): void;
  beforeFirstSubscribe(run: () => void): void;
  cut(start: string, keepThrough: number): Promise<void>;
}

export async function testHub(socket: string, token: string, start: string, log: Event[]): Promise<TestHub> {
  let current = start;
  let events = log;
  let before: (() => void) | undefined;
  const served: Served[] = [];
  const sockets = new Set<net.Socket>();
  const subscribers: { conn: net.Socket; id: unknown; after: number }[] = [];
  const head = (): number => events.at(-1)?.log_pos ?? 0;
  const write = (conn: net.Socket, line: Line): void => {
    if (!conn.destroyed && conn.writable) conn.write(`${JSON.stringify({ v: 1, ...line })}\n`);
  };
  const askRows = (): Line[] => events.filter((event) => event.kind === 'ask.created').map((event) => ({
    ask: handleOf(event), kind: (event.data as Line).kind, session: event.session, status: 'shown', outcome: 'unanswered',
    owner: (event.data as Line).owner, question: questionOf(event), actor: event.actor, scope: event.scope,
  }));
  const answer = (conn: net.Socket, call: Line): void => {
    const method = String(call.method);
    const params = isLine(call.params) ? call.params : {};
    if (method === 'stream.subscribe' && before) {
      const first = before;
      before = undefined;
      first();
    }
    const end = head();
    let result: Line = {};
    if (method === 'inbox.read') result = { start: current, log_pos: end, asks: askRows() };
    else if (method === 'events.read') {
      const after = typeof params.after === 'number' ? params.after : 0;
      const limit = typeof params.limit === 'number' ? params.limit : 1000;
      result = { start: current, log_pos: end, events: events.filter((event) => event.log_pos > after).slice(0, limit) };
    } else if (method === 'stream.subscribe') {
      const after = typeof params.after === 'number' ? params.after : end;
      result = { subscribed: true, after, start: current };
    }
    served.push({ method, params, log_pos: end, start: current, at: Date.now() });
    write(conn, { id: call.id, result });
    if (method === 'stream.subscribe') {
      const after = Number(result.after);
      for (const event of events.filter((e) => e.log_pos > after)) write(conn, { id: call.id, event });
      subscribers.push({ conn, id: call.id, after });
    }
    bus.emit('moved');
  };
  const listen = (): Promise<net.Server> => new Promise((ready, fail) => {
    rmSync(socket, { force: true });
    const server = net.createServer((conn) => {
      sockets.add(conn);
      conn.on('close', () => sockets.delete(conn));
      conn.on('error', () => conn.destroy());
      let buffer = '';
      let greeted = false;
      write(conn, { hello: 'deep-hub', start: current, contract: '1.0', features: APP_CALLS });
      conn.setEncoding('utf8').on('data', (chunk: string) => {
        buffer += chunk;
        for (let nl = buffer.indexOf('\n'); nl >= 0; nl = buffer.indexOf('\n')) {
          const raw = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          let call: unknown;
          try {
            call = JSON.parse(raw);
          } catch {
            continue;
          }
          if (!isLine(call)) continue;
          if (!greeted) {
            greeted = true;
            if (call.hello !== 'app' || call.token !== token) {
              write(conn, { id: null, error: { code: 'credential', message: 'not the control token', retryable: false } });
              conn.end();
              return;
            }
            write(conn, { role: 'app' });
            continue;
          }
          answer(conn, call);
        }
      });
    });
    server.once('error', fail);
    server.listen(socket, () => ready(server));
  });
  let server = await listen();
  const close = (): Promise<void> => new Promise((closed) => {
    for (const conn of sockets) conn.destroy();
    sockets.clear();
    subscribers.splice(0);
    server.close(() => closed());
  });
  closers.push(() => void close());
  return {
    start: () => current,
    log: () => events,
    head,
    served: () => served,
    append(event) {
      events.push(event);
      for (const s of subscribers) if (event.log_pos > s.after) write(s.conn, { id: s.id, event });
      bus.emit('moved');
    },
    beforeFirstSubscribe(first) {
      before = first;
    },
    async cut(start, keepThrough) {
      await close();
      events = events.filter((event) => event.log_pos <= keepThrough);
      current = start;
      server = await listen();
      bus.emit('moved');
    },
  };
}

function run(command: string, args: string[], timeoutMs: number): Promise<{ code: number | null; stderr: string }> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: REPO, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, stdio: ['ignore', 'ignore', 'pipe'] });
    children.add(child);
    let stderr = '';
    child.stderr!.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
    // deadline: a build that never ends is stopped by its PID and reads as BLOCKED, instead of hanging the file.
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      children.delete(child);
      done({ code, stderr });
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      children.delete(child);
      done({ code: null, stderr: error.message });
    });
  });
}

let built: Promise<void> | undefined;
export function buildLive(): Promise<void> {
  if (process.platform !== 'darwin') return Promise.resolve(blocked(`the app's window draws on macOS only; this is ${process.platform}`));
  built ??= run('cargo', ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-live'], 120 * MINUTE).then((r) => {
    if (r.code !== 0 || !existsSync(LIVE)) blocked(`cargo build -p deep-replica --bin deep-live failed: ${r.stderr.slice(-3000)}`);
  });
  return built;
}

export interface Frame { frame: number; at: number; log_pos: number; names: string[] }

export interface Window {
  ready(): boolean;
  frames(): Frame[];
  stderr(): string;
}

export async function openWindow(h: Home): Promise<Window> {
  const out = join(h.home, 'needs-you.watch.jsonl');
  writeFileSync(out, '');
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('GIT_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('CODEX')) continue;
    env[key] = value;
  }
  env.HOME = h.home;
  const child = spawn(LIVE, ['--view', 'needs-you', '--out', out, '--watch'], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
  children.add(child);
  let stderr = '';
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
  child.on('exit', () => bus.emit('moved'));
  const watcher: FSWatcher = watch(out, () => bus.emit('moved'));
  closers.push(() => watcher.close());
  const lines = (): Line[] => readFileSync(out, 'utf8').split('\n').filter(Boolean).flatMap((raw) => {
    try {
      const value: unknown = JSON.parse(raw);
      return isLine(value) ? [value] : [];
    } catch {
      return [];
    }
  });
  const window: Window = {
    ready: () => lines().some((line) => line.ready === true),
    frames: () => lines().filter((line) => typeof line.frame === 'number').map((line) => ({
      frame: Number(line.frame), at: Number(line.at), log_pos: Number(line.log_pos),
      names: Array.isArray(line.names) ? line.names.map(String) : [],
    })),
    stderr: () => stderr,
  };
  const ready = await waitFor(() => window.ready() || child.exitCode !== null || child.signalCode !== null, 2 * MINUTE);
  if (!ready || !window.ready()) blocked(`deep-live --view needs-you --watch drew no frame on the test hub in 2 minutes (it needs a shown window on an unlocked display): ${stderr.slice(-1500)}`);
  return window;
}

export const shows = (frame: Frame | undefined, event: Event): boolean => frame !== undefined && frame.names.some((name) => name.includes(questionOf(event)));
