import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTRACT, FEATURES } from '../../../packages/hub/src/wire.ts';
import {
  CLI, buildDeepHook, childEnv, cleanup, control, fromHere, hookRequest, installedRoot, makeHome, newSession, own, REPO, result, run, sendHook,
  startHub, stopHub, ulid, type Conn, type Hub, type Line, type Session,
} from '../16/helpers.ts';

export { cleanup, control, makeHome, newSession, result, startHub, stopHub, type Conn, type Hub, type Line, type Session };

export const MINUTE = 60_000;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function needCliAndDeepHook(): Promise<void> {
  if (!existsSync(CLI)) blocked(`the CLI isn't built at ${CLI}: run npm ci and npm run build --workspaces`);
  return buildDeepHook();
}

const PROBE_NAME = 'acceptance-34-redraft2-probe';
const PROBE_SOURCE = fileURLToPath(new URL('./probe/main.rs', import.meta.url));
const PROBE_HOME = join(REPO, 'target', PROBE_NAME);
const PROBE = join(PROBE_HOME, 'build', 'debug', PROBE_NAME);
let probeBuilt: Promise<void> | undefined;

export function buildAppProbe(): Promise<void> {
  probeBuilt ??= (async () => {
    const crate = join(PROBE_HOME, 'crate');
    mkdirSync(join(crate, 'src'), { recursive: true });
    writeFileSync(join(crate, 'Cargo.toml'), [
      '[package]',
      `name = "${PROBE_NAME}"`,
      'version = "0.0.0"',
      'edition = "2021"',
      'license = "Apache-2.0"',
      'publish = false',
      '',
      '[dependencies]',
      `deep-app = { path = ${JSON.stringify(join(REPO, 'crates', 'deep-app'))} }`,
      'serde_json = "1"',
      '',
      '[workspace]',
      '',
    ].join('\n'));
    copyFileSync(PROBE_SOURCE, join(crate, 'src', 'main.rs'));
    copyFileSync(join(REPO, 'Cargo.lock'), join(crate, 'Cargo.lock'));
    const built = await run('cargo', ['build', '--offline', '-q', '--manifest-path', join(crate, 'Cargo.toml'), '--target-dir', join(PROBE_HOME, 'build')], {
      cwd: REPO, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, timeoutMs: 120 * MINUTE,
    });
    if (built.code !== 0 || !existsSync(PROBE)) blocked(`the app's record reader probe didn't build (cargo exit ${built.code}): ${built.stderr.slice(-3000)}`);
  })();
  return probeBuilt;
}

export interface Shown { start: string; log_pos: number; events: number[]; needs_you: string[] }
export interface ProbeLine { connected: boolean; view: Shown | null }

export class AppReader {
  readonly lines: ProbeLine[] = [];
  private partial = '';
  private err = '';
  private exited = false;
  private readonly waiters = new Set<() => void>();
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      const parts = (this.partial + chunk).split('\n');
      this.partial = parts.pop() ?? '';
      for (const part of parts.filter(Boolean)) {
        try { this.lines.push(JSON.parse(part) as ProbeLine); } catch { this.err += `unreadable line: ${part}\n`; }
      }
      this.wake();
    });
    child.stderr!.setEncoding('utf8').on('data', (chunk: string) => (this.err = (this.err + chunk).slice(-4000)));
    child.on('exit', () => { this.exited = true; this.wake(); });
  }

  static start(home: string): AppReader {
    if (!existsSync(PROBE)) blocked(`the app's record reader probe isn't built at ${PROBE}`);
    const child = spawn(PROBE, [], { cwd: REPO, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    return new AppReader(child);
  }

  private wake(): void { for (const waiter of [...this.waiters]) waiter(); }

  stderr(): string { return this.err; }

  last(): Shown | null { return this.lines.at(-1)?.view ?? null; }

  shownFrom(from: number, matches: (view: Shown) => boolean, ms: number): Promise<Shown | undefined> {
    return new Promise((resolve) => {
      const done = (view: Shown | undefined) => { clearTimeout(timer); this.waiters.delete(check); resolve(view); };
      const check = () => {
        const hit = this.lines.slice(from).find((line) => line.view !== null && matches(line.view));
        if (hit) done(hit.view!);
        else if (this.exited) done(undefined);
      };
      // deadline: an app that never shows it fails the test with what it showed last, instead of hanging it
      const timer = setTimeout(() => done(undefined), ms);
      this.waiters.add(check);
      check();
    });
  }

  stop(): void {
    if (!this.exited) this.child.kill('SIGTERM');
  }
}

export interface ScriptedAsk { id: string; handle: string; question: string; event: Line }

export function askAt(logPos: number, session: string): ScriptedAsk {
  const ts = Date.now();
  const id = ulid(ts);
  const question = 'Keep the session cache on SQLite or on plain files?';
  return {
    id, handle: `ask:${id}`, question,
    event: {
      v: 1, id, kind: 'ask.created', log_pos: logPos, writer: 'core', actor: 'you', scope: 'you', ts, session, agent: 'claude-code',
      data: {
        kind: 'choice', question,
        options: [{ id: 'sqlite', label: 'SQLite', decision: 'none' }, { id: 'files', label: 'Plain files', decision: 'none' }],
        recommended: 'sqlite', deadline: ts + 3_600_000, fallback: 'sqlite', default: 'sqlite', provisional: false, owner: 'you',
        key: 'a'.repeat(64),
      },
      evidence: [], verified: true,
    },
  };
}

export interface ScriptedHub {
  start: string;
  log: Line[];
  inboxReads: number[];
  subscribedAfter: number[];
  appendedBeforeSubscribe: boolean;
  close(): Promise<void>;
}

export async function serveScriptedHub(home: string, o: { readAt: number; onFirstInboxRead: (hub: ScriptedHub) => void }): Promise<ScriptedHub> {
  const root = installedRoot(home);
  mkdirSync(join(root, 'app'), { recursive: true, mode: 0o700 });
  const token = `app-${ulid()}`;
  writeFileSync(join(root, 'app', 'hub.token'), `${token}\n`, { mode: 0o600 });
  const sockets = new Set<net.Socket>();
  const end = () => Math.max(o.readAt, ...hub.log.map((event) => event.log_pos as number));
  const write = (socket: net.Socket, line: Line) => socket.write(`${JSON.stringify({ v: 1, ...line })}\n`);
  const openAsks = () => hub.log.filter((event) => event.kind === 'ask.created').map((event) => ({
    ask: `ask:${event.id}`, kind: event.data.kind, session: event.session, status: 'shown', outcome: 'unanswered', question: event.data.question,
  }));
  const hub: ScriptedHub = {
    start: ulid(), log: [], inboxReads: [], subscribedAfter: [], appendedBeforeSubscribe: false,
    close: () => new Promise((resolve) => { for (const socket of sockets) socket.destroy(); server.close(() => resolve()); }),
  };
  const answer = (socket: net.Socket, line: Line) => {
    const { id, method, params = {} } = line;
    if (method === 'inbox.read') {
      const logPos = end();
      hub.inboxReads.push(logPos);
      write(socket, { id, result: { log_pos: logPos, asks: openAsks(), rest: 0, next: null, offers: [], start: hub.start } });
      if (hub.inboxReads.length === 1) {
        o.onFirstInboxRead(hub);
        hub.appendedBeforeSubscribe = hub.subscribedAfter.length === 0;
      }
      return;
    }
    if (method === 'events.read') {
      const after = Number(params.after ?? 0);
      const limit = Number(params.limit ?? 1000);
      const events = hub.log.filter((event) => (event.log_pos as number) > after).slice(0, limit);
      const full = events.length === limit;
      write(socket, { id, result: { log_pos: full ? events.at(-1)!.log_pos : Math.max(after, end()), events, more: false, start: hub.start } });
      return;
    }
    if (method === 'stream.subscribe') {
      const after = Number(params.after ?? 0);
      hub.subscribedAfter.push(after);
      write(socket, { id, result: { subscribed: true, after, start: hub.start } });
      for (const event of hub.log.filter((e) => (e.log_pos as number) > after)) write(socket, { id, event });
      return;
    }
    if (method === 'notifications.report') {
      write(socket, { id, result: { reported: true } });
      return;
    }
    write(socket, { id, error: { code: 'unknown_method', retryable: false, remediation: `The scripted hub serves no method ${String(method)}.`, path: '/method', actual: method ?? null, evidence: [] } });
  };
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    write(socket, { hello: 'deep-hub', start: hub.start, contract: CONTRACT, features: FEATURES });
    let buffer = '';
    socket.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      let at: number;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const raw = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        let line: Line;
        try { line = JSON.parse(raw) as Line; } catch { continue; }
        if (line.hello === 'app') write(socket, line.token === token ? { role: 'app' } : { error: { code: 'credential', retryable: false, remediation: 'Present the app token.', path: '/token', actual: null, evidence: [] } });
        else if (line.method) answer(socket, line);
      }
    });
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(join(root, 'hub.sock'), () => resolve()); });
  return hub;
}

export async function logEnd(conn: Conn): Promise<number> {
  return Number(result(await conn.call('inbox.read', {}, MINUTE)).log_pos);
}

export async function eventsAfter(conn: Conn, after: number): Promise<Line[]> {
  const out: Line[] = [];
  for (;;) {
    const page = result(await conn.call('events.read', { after, limit: 1000 }, MINUTE));
    const events = page.events as Line[];
    if (!events.length) return out;
    out.push(...events);
    after = events.at(-1)!.log_pos as number;
  }
}

export async function firstFrameStart(hub: Hub, after: number): Promise<unknown> {
  const app = await control(hub, 'app');
  try {
    return result(await app.call('stream.subscribe', { after }, MINUTE)).start;
  } finally {
    app.close();
  }
}

export const TEST_VFS = { cutAfter: Number.MAX_SAFE_INTEGER };
export const DROPPED = [900, 901, 902, 903, 904, 905];

export interface ShownBeforeCut { hub: Hub; home: string; app: AppReader; session: Session; start: string }

const describeEvents = (events: readonly Line[]): string => events.map((e) => `${e.log_pos as number} ${e.kind as string}${e.session ? ` (${e.session as string})` : ''}`).join(', ');

async function attemptShownBeforeCut(problems: string[]): Promise<ShownBeforeCut | undefined> {
  const home = makeHome();
  const hub = await startHub({ home, vfs: TEST_VFS }, 2 * MINUTE);
  let app: AppReader | undefined;
  let kept = false;
  const cli = await control(hub);
  try {
    const session = newSession(home, 'claude-code');
    const started = await sendHook(hub.socket, fromHere(hookRequest(session, 'SessionStart')), 30_000);
    if (!started.ack) blocked(`the hub didn't acknowledge the session's SessionStart: ${JSON.stringify(started).slice(0, 600)}`);
    let end = await logEnd(cli);
    while (end < 899) {
      result(await cli.call('test.load', { verdicts: 899 - end }, 30 * MINUTE));
      end = await logEnd(cli);
    }
    const last = (await eventsAfter(cli, 898)).filter((e) => (e.log_pos as number) <= 899).at(-1);
    if (end !== 899 || last?.log_pos !== 899 || last.kind !== 'verdict.made') {
      problems.push(`the log reached ${end}, not 899 with a verdict.made (a FULL commit) there: ${describeEvents(await eventsAfter(cli, 895))}`);
      return undefined;
    }
    const start = String(await firstFrameStart(hub, 899));
    app = AppReader.start(home);
    const reading = await app.shownFrom(0, (v) => v.start === start && v.log_pos === 899, 2 * MINUTE);
    if (!reading) blocked(`the app never read the record at log_pos 899 under the hub's start ${start}: it showed ${JSON.stringify(app.last())}; ${app.stderr().slice(-1500)}`);
    for (let n = 0; n < 6; n++) {
      const r = await sendHook(hub.socket, fromHere(hookRequest(session, 'PreToolUse')), 30_000);
      if (!r.ack) blocked(`the hub didn't acknowledge PreToolUse ${n + 1}: ${JSON.stringify(r).slice(0, 600)}`);
    }
    const shown = await app.shownFrom(0, (v) => DROPPED.every((p) => v.events.includes(p)), 2 * MINUTE);
    const after = await eventsAfter(cli, 899);
    if (after.length !== 6 || !after.every((e, i) => e.log_pos === 900 + i && e.kind === 'tool.before' && e.session === session.id)) {
      problems.push(`the six PreToolUse hooks didn't land alone at log_pos 900 to 905: ${describeEvents(after)}`);
      return undefined;
    }
    if (!shown) throw Error(`#34.6ce4b9ff: the app never showed the events at log_pos 900 to 905 before the cut; it showed ${JSON.stringify(app.last())}; ${app.stderr().slice(-1500)}`);
    kept = true;
    return { hub, home, app, session, start };
  } finally {
    cli.close();
    if (!kept) {
      app?.stop();
      await stopHub(hub);
    }
  }
}

export async function showSixEventsBeforeCut(): Promise<ShownBeforeCut> {
  const problems: string[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const ready = await attemptShownBeforeCut(problems);
    if (ready) return ready;
  }
  return blocked(`setup: in three fresh hubs the record never held a FULL commit at 899 and our six events alone at 900 to 905: ${problems.join('; ')}`);
}

