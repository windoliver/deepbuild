import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { getSchema, type JsonValue, type Schema } from '../../../packages/contracts/src/index.ts';
import { serveAt } from '../../../packages/conformance/src/index.ts';

export type Obj = Record<string, any>;
export const TAG = '#340.b3c2bc3d';
export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');

export const tag = (n = 4) => randomBytes(n).toString('hex');
export const noteWords = () => `Make the cart total round to two decimal places, note ${tag()}.`;
export const requestId = () => `r${tag(8)}`;

export function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: bounds a wait on the hub's reply or the waiter's wake; it never paces the test
  const late = new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export async function eventually<T>(probe: () => T, done: (value: T) => boolean, ms: number): Promise<T> {
  const until = Date.now() + ms;
  let value = probe();
  while (!done(value) && Date.now() < until) {
    // deadline: polls the record until what the hub appends off the hook's path lands, or the bound runs out
    await new Promise((resolve) => setTimeout(resolve, 200));
    value = probe();
  }
  return value;
}

export interface Hub { home: string; root: string; socket: string }
const ASKS_CONFIG = { asks: {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
} };

const GROUP_MS = 60_000;
function groupRuns(group: number): boolean {
  try { process.kill(-group, 0); return true; } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ESRCH') return false;
    if (code === 'EPERM') return true;
    throw error;
  }
}

export async function withHub(body: (hub: Hub) => Promise<void>): Promise<void> {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'b340-')));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(root, 'config.json'), JSON.stringify(ASKS_CONFIG));
  writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({}));
  let output = '';
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1' };
  for (const name of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ANTHROPIC_BASE_URL', 'GH_TOKEN', 'GITHUB_TOKEN', 'GH_HOST', 'GH_CONFIG_DIR', 'DEEP_HUB_PLANT']) delete env[name];
  const child: ChildProcess = spawn(process.execPath, [CLI, 'hub', 'run'], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  child.stderr!.on('data', (d) => { output += d; });
  try {
    const ready = new Promise<boolean>((resolve) => { child.stdout!.once('data', () => resolve(true)); child.once('exit', () => resolve(false)); });
    const up = await within(ready, 60_000);
    if (!up) throw Error(`BLOCKED: the hub was not ready within 60 s; its output: ${output}`);
    await body({ home, root, socket: join(root, 'hub.sock') });
  } finally {
    if (child.exitCode === null && child.signalCode === null) await new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGTERM'); });
    if (await eventually(() => groupRuns(child.pid!), (runs) => !runs, GROUP_MS)) throw Error(`BLOCKED: processes the hub started (its process group ${child.pid}) still ran ${GROUP_MS / 1000} s after the hub exited, so its home ${home} can't be removed`);
    rmSync(home, { recursive: true, force: true });
  }
}

const appToken = (hub: Hub) => readFileSync(join(hub.root, 'app', 'hub.token'), 'utf8').trim();

export function noteFromApp(hub: Hub, session: string, text: string, request: string): Promise<Obj> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buf = '';
    let step = 0;
    // deadline: a hub that never answers session.note is BLOCKED, not a hang
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: no reply to session.note (request ${request}) within 30 s`)); }, 30_000);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(Error(`BLOCKED: session.note couldn't reach the hub: ${String(error)}`)); });
    sock.on('data', (chunk: string) => {
      buf += chunk;
      for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
        const l = JSON.parse(buf.slice(0, i)) as Obj;
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'app', token: appToken(hub) })}\n`); continue; }
        if (step === 1 && (l.role !== undefined || l.error !== undefined)) {
          if (l.role !== 'app') { clearTimeout(timer); sock.destroy(); reject(Error(`BLOCKED: the hub refused the app hello: ${JSON.stringify(l)}`)); return; }
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 'note#1', method: 'session.note', params: { session, text, request } })}\n`);
          continue;
        }
        if (step === 2 && l.id === 'note#1') {
          clearTimeout(timer);
          sock.destroy();
          if (l.error || l.result?.request !== request) reject(Error(`BLOCKED: the hub didn't take the note (request ${request}): ${JSON.stringify(l)}`));
          else resolve(l.result as Obj);
        }
      }
    });
  });
}

const WAITER = `const net = require('node:net');
const [socket, session, cwd] = process.argv.slice(1);
const say = (line) => process.stdout.write(JSON.stringify(line) + '\\n');
const sock = net.connect(socket);
let buf = '';
let step = 0;
sock.setEncoding('utf8');
sock.on('data', (d) => {
  buf += d;
  for (let i; (i = buf.indexOf('\\n')) >= 0; buf = buf.slice(i + 1)) {
    const l = JSON.parse(buf.slice(0, i));
    if (step === 0) { step = 1; sock.write(JSON.stringify({ v: 1, hello: 'waiter', session }) + '\\n'); continue; }
    if (step === 1) {
      if (l.error) { say({ woken: l.error }); sock.destroy(); return; }
      step = 2;
      sock.write(JSON.stringify({ v: 1, id: 1, method: 'session.wait', params: { session, cwd, since: Date.now() } }) + '\\n', () => say({ sent: true }));
      continue;
    }
    if (l.id === 1) { say({ woken: l.result ?? l.error }); sock.destroy(); }
  }
});
sock.on('close', () => process.exit(0));
sock.on('error', () => process.exit(0));
`;

export function waiter(hub: Hub, s: Session): { sent: Promise<void>; woken: Promise<Obj | undefined> } {
  const agent = agents.get(s.id)!;
  let buf = '';
  let markSent: () => void = () => undefined;
  const sent = new Promise<void>((resolve) => { markSent = resolve; });
  const woken = new Promise<Obj | undefined>((resolve) => {
    const read = (d: Buffer) => {
      buf += d;
      for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
        const l = JSON.parse(buf.slice(0, i)) as Obj;
        if (l.sent) markSent();
        if ('woken' in l) { markSent(); agent.stdout!.off('data', read); resolve(l.woken as Obj | undefined); }
      }
    };
    agent.stdout!.on('data', read);
    agent.once('exit', () => { markSent(); resolve(undefined); });
  });
  agent.send({ args: ['-e', WAITER, hub.socket, s.id, s.cwd] });
  return { sent, woken };
}

export interface Recorded { id: string; log_pos: number; v: number; ts: number; writer: string; actor: string; scope: string; kind: string; subject: string | null; data: Obj }
export function recorded(hub: Hub, kind: string, session?: string): Recorded[] {
  const db = new DatabaseSync(join(hub.root, 'ledger.db'), { readOnly: true });
  try {
    const rows = (session === undefined
      ? db.prepare('SELECT id, log_pos, v, ts, writer, actor, scope, kind, subject, data FROM events WHERE kind = ? ORDER BY log_pos').all(kind)
      : db.prepare('SELECT id, log_pos, v, ts, writer, actor, scope, kind, subject, data FROM events WHERE kind = ? AND session_id = ? ORDER BY log_pos').all(kind, session)) as (Omit<Recorded, 'data'> & { data: string })[];
    return rows.map((r) => ({ ...r, data: JSON.parse(r.data) as Obj }));
  } finally { db.close(); }
}

export const promptsShown = (events: readonly Recorded[]) => JSON.stringify(events.map((e) => ({ log_pos: e.log_pos, v: e.v, from: e.data.from, request: e.data.request ?? null, tasks: e.data.tasks, text: String(e.data.text ?? '').slice(0, 160) })));

export function minorBeforeApp(): Schema {
  const schema = getSchema('user.ask@1') as Obj;
  const data = schema.properties.data as Obj;
  data.properties.from.enum = (data.properties.from.enum as string[]).filter((member) => member !== 'app');
  delete data.properties.request;
  return schema as Schema;
}

export function fromReadBeforeApp(e: Recorded): unknown {
  const event: Obj = { v: e.v, id: e.id, kind: e.kind, writer: e.writer, actor: e.actor, scope: e.scope, ts: e.ts, log_pos: e.log_pos, data: e.data };
  if (e.subject) event.subject = e.subject;
  return (serveAt(minorBeforeApp(), event as JsonValue) as Obj).data?.from;
}

export function checkout(home: string, folder: string): string {
  const dir = join(home, folder);
  mkdirSync(dir, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Blind 340', '-c', 'user.email=blind-340@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
    { cwd: dir, env: { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(dir, 'total.ts'), 'export const total = (items: number[]) => items.reduce((a, b) => a + b, 0);\n');
  git('add', 'total.ts');
  git('commit', '-q', '-m', 'total');
  return dir;
}

export interface Session { id: string; cwd: string; transcript: string; agent: number; prompt: number }
const agents = new Map<string, ChildProcess>();
const AGENT = "const { spawn } = require('node:child_process'); process.on('message', (m) => { spawn(process.execPath, m.args, { stdio: ['ignore', 'inherit', 'ignore'] }); }); setInterval(() => {}, 1e6);";
export function endAgents(): void {
  for (const a of agents.values()) a.kill('SIGTERM');
  agents.clear();
}
export function newSession(hub: Hub, cwd: string): Session {
  const id = randomUUID();
  const project = join(hub.home, '.claude', 'projects', cwd.replaceAll('/', '-'));
  mkdirSync(project, { recursive: true });
  const transcript = join(project, `${id}.jsonl`);
  writeFileSync(transcript, '');
  const agent = spawn(process.execPath, ['-e', AGENT], { stdio: ['ignore', 'pipe', 'ignore', 'ipc'] });
  agents.set(id, agent);
  return { id, cwd, transcript, agent: agent.pid!, prompt: 0 };
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulidAt(at: number): string {
  let time = '';
  for (let t = at, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32]! + time;
  return time + [...randomBytes(16)].map((b) => CROCKFORD[b % 32]).join('');
}
function hookLine(s: Session, event: string, extra: Obj, at: number): string {
  return `${JSON.stringify({ v: 1, agent: 'claude-code', event, seq: String(BigInt(at) * 1_000_000n), id: ulidAt(at), pid: process.pid, ppid: s.agent, matched: [],
    payload: { session_id: s.id, cwd: s.cwd, transcript_path: s.transcript, hook_event_name: event, ...extra } })}\n`;
}
export function hookReply(hub: Hub, s: Session, event: string, extra: Obj, at: number = Date.now()): Promise<Obj | undefined> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buf = '';
    let helloed = false;
    const lines: Obj[] = [];
    sock.on('data', (d) => {
      buf += d;
      for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
        const l = JSON.parse(buf.slice(0, i)) as Obj;
        if (!helloed) { helloed = true; sock.write(hookLine(s, event, extra, at)); continue; }
        lines.push(l);
      }
    });
    sock.on('close', () => (lines.some((l) => 'ack' in l) ? resolve(lines.find((l) => 'exit' in l)) : reject(Error(`BLOCKED: the hub didn't acknowledge ${event}: ${JSON.stringify(lines)}`))));
    sock.on('error', reject);
  });
}
const appendEntry = (s: Session, entry: Obj) => appendFileSync(s.transcript, `${JSON.stringify({ uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, isSidechain: false, ...entry })}\n`);

export async function typedInTerminal(hub: Hub, s: Session, prompt: string, at: number = Date.now()): Promise<{ promptId: string; reply: Obj | undefined }> {
  const promptId = `p${++s.prompt}`;
  appendEntry(s, { type: 'user', promptId, message: { role: 'user', content: prompt }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  const reply = await hookReply(hub, s, 'UserPromptSubmit', { prompt, prompt_id: promptId }, at);
  return { promptId, reply };
}

export async function wakeTurn(hub: Hub, s: Session, stderr: string): Promise<Obj | undefined> {
  const promptId = `p${++s.prompt}`;
  const prompt = `<task-notification>\n<summary>Stop hook feedback</summary>\n</task-notification>\n<system-reminder>\nStop hook blocking error from command "Stop": ${stderr.replace(/\n+$/, '')}\n\n</system-reminder>`;
  appendFileSync(s.transcript, `${JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: new Date().toISOString(), sessionId: s.id, content: prompt })}\n`);
  appendEntry(s, { type: 'user', promptId, message: { role: 'user', content: prompt } });
  return hookReply(hub, s, 'UserPromptSubmit', { prompt, prompt_id: promptId });
}

export async function idleAfterQuestion(hub: Hub, s: Session): Promise<void> {
  const at = Date.now();
  await hookReply(hub, s, 'SessionStart', { source: 'startup' }, at - 2000);
  const { promptId } = await typedInTerminal(hub, s, 'What does total.ts return for an empty cart?', at - 1000);
  await hookReply(hub, s, 'Stop', { prompt_id: promptId, stop_hook_active: false, last_assistant_message: 'It returns 0 for an empty cart.' });
}
