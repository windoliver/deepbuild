import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Obj = Record<string, any>;

export const TAG = '#340.b3c2bc3d';
export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function ulidAt(at: number): string {
  let time = '';
  for (let t = at, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32]! + time;
  return time + [...randomBytes(16)].map((b) => CROCKFORD[b % 32]).join('');
}
export const requestId = (): string => ulidAt(Date.now());
export const tag = (): string => randomBytes(4).toString('hex');

export function sleep(ms: number): Promise<void> {
  return new Promise((done) => {
    // deadline: paces a poll of the hub's record; the poll's own bound ends it
    setTimeout(done, ms);
  });
}

export function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<undefined>((done) => {
    // deadline: bounds a wait on the hub's reply or the waiter's wake; it never paces the test
    timer = setTimeout(() => done(undefined), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export async function pollUntil<T>(probe: () => Promise<T | undefined>, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const got = await probe();
    if (got !== undefined || Date.now() > end) return got;
    await new Promise((resolve) => setTimeout(resolve, 200)); // deadline: polls between probes until pollUntil's own bound ends
  }
}

export interface Hub { home: string; root: string; socket: string; child: ChildProcess; agent: ChildProcess; output: () => string }

const ASKS_CONFIG = { asks: {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
} };

const hubs: Hub[] = [];

const WAITER = `
const net = require('node:net');
const [socket, hello, request] = process.argv.slice(1);
const sock = net.connect(socket);
let step = 0, buf = '', done = false;
const finish = (line) => { if (done) return; done = true; sock.destroy(); if (line) process.stdout.write(line + '\\n', () => process.exit(0)); else process.exit(0); };
sock.on('data', (d) => {
  buf += d;
  for (let i; (i = buf.indexOf('\\n')) >= 0; buf = buf.slice(i + 1)) {
    const l = JSON.parse(buf.slice(0, i));
    if (step === 0) { step = 1; sock.write(hello + '\\n'); continue; }
    if (step === 1) { step = 2; if (l.error) return finish(JSON.stringify({ reply: l })); sock.write(request + '\\n', () => process.stdout.write(JSON.stringify({ sent: true }) + '\\n')); continue; }
    if (l.id === 1) return finish(JSON.stringify({ reply: l }));
  }
});
sock.on('error', () => finish());
sock.on('close', () => finish());
`;

const AGENT = `
const { spawn } = require('node:child_process');
const kids = new Map();
process.on('message', (m) => {
  if (m.end !== undefined) { kids.get(m.end)?.kill('SIGKILL'); kids.delete(m.end); return; }
  const kid = spawn(process.execPath, ['-e', m.waiter, m.socket, m.hello, m.request], { stdio: ['ignore', 'pipe', 'ignore'] });
  kids.set(m.key, kid);
  let buf = '';
  kid.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\\n')) >= 0; buf = buf.slice(i + 1)) process.send({ key: m.key, line: buf.slice(0, i) }); });
  kid.on('exit', () => { kids.delete(m.key); if (process.connected) process.send({ key: m.key, exit: true }); });
});
process.on('disconnect', () => { for (const kid of kids.values()) kid.kill('SIGKILL'); process.exit(0); });
`;

export async function startHub(): Promise<Hub> {
  const home = realpathSync(mkdtempSync('/tmp/b340-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(root, 'config.json'), JSON.stringify(ASKS_CONFIG));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1' };
  for (const name of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ANTHROPIC_BASE_URL', 'GH_TOKEN', 'GITHUB_TOKEN', 'GH_HOST', 'GH_CONFIG_DIR']) delete env[name];
  let output = '';
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr!.on('data', (d) => { output += d; });
  const ready = new Promise<boolean>((resolve) => {
    child.stdout!.on('data', () => resolve(true));
    child.once('exit', () => resolve(false));
  });
  const agent = spawn(process.execPath, ['-e', AGENT], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  const hub: Hub = { home, root, socket: join(root, 'hub.sock'), child, agent, output: () => output };
  hubs.push(hub);
  const up = await within(ready, 120_000);
  if (!up) throw Error(`BLOCKED: deep hub run was not ready within 120 s; its output: ${output.slice(0, 2000)}`);
  return hub;
}

function exited(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((done) => child.once('exit', () => done()));
}

export async function stopHubs(): Promise<void> {
  for (const hub of hubs.splice(0)) {
    if (hub.child.exitCode === null && hub.child.signalCode === null && hub.child.pid) process.kill(hub.child.pid, 'SIGTERM');
    if (!(await within(exited(hub.child).then(() => true), 15_000)) && hub.child.pid) process.kill(hub.child.pid, 'SIGKILL');
    await exited(hub.child);
    if (hub.agent.exitCode === null && hub.agent.pid) process.kill(hub.agent.pid, 'SIGKILL');
    rmSync(hub.home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

const tokenOf = (hub: Hub, role: 'app' | 'cli'): string => readFileSync(role === 'app' ? join(hub.root, 'app', 'hub.token') : join(hub.root, 'control.token'), 'utf8').trim();

function lines(sock: net.Socket, each: (line: Obj) => void): void {
  let buf = '';
  sock.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) each(JSON.parse(buf.slice(0, i)) as Obj);
  });
}

export function control(hub: Hub, role: 'app' | 'cli', method: string, params: Obj): { sent: Promise<void>; reply: Promise<Obj | undefined>; end: () => void } {
  const sock = net.connect(hub.socket);
  let step = 0;
  let markSent: () => void = () => undefined;
  const sent = new Promise<void>((resolve) => { markSent = resolve; });
  const reply = new Promise<Obj | undefined>((resolve) => {
    lines(sock, (l) => {
      if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: role, token: tokenOf(hub, role) })}\n`); return; }
      if (step === 1) {
        step = 2;
        if (l.role !== role) { sock.destroy(); resolve({ error: { hello: l } }); return; }
        sock.write(`${JSON.stringify({ v: 1, id: 'c1', method, params })}\n`, () => markSent());
        return;
      }
      if (l.id === 'c1') { sock.destroy(); resolve(l); }
    });
    sock.on('error', () => resolve(undefined));
    sock.on('close', () => resolve(undefined));
  });
  return { sent, reply, end: () => sock.destroy() };
}

export async function call(hub: Hub, role: 'app' | 'cli', method: string, params: Obj): Promise<Obj> {
  const c = control(hub, role, method, params);
  const reply = await within(c.reply, 60_000);
  c.end();
  if (!reply) throw Error(`BLOCKED: the hub gave no reply to ${method} on a ${role} connection within 60 s`);
  return reply;
}

export async function allEvents(hub: Hub): Promise<Obj[]> {
  const out: Obj[] = [];
  for (let after = 0; ;) {
    const reply = await call(hub, 'cli', 'events.read', { after, limit: 1000 });
    const page = reply.result?.events as Obj[] | undefined;
    if (!page) throw Error(`BLOCKED: events.read gave no events: ${JSON.stringify(reply).slice(0, 600)}`);
    if (!page.length) return out;
    out.push(...page);
    after = Number(page[page.length - 1]!.log_pos);
  }
}

export interface Session { id: string; cwd: string; transcript: string }

export function newSession(hub: Hub): Session {
  const id = randomUUID();
  const cwd = join(hub.home, 'work');
  mkdirSync(cwd, { recursive: true });
  const project = join(hub.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
  mkdirSync(project, { recursive: true });
  const transcript = join(project, `${id}.jsonl`);
  writeFileSync(transcript, '');
  return { id, cwd, transcript };
}

export interface HookSent { id: string; lines: Obj[] }

export function hook(hub: Hub, s: Session, event: string, extra: Obj, at: number = Date.now()): Promise<HookSent> {
  const id = ulidAt(at);
  const request = { v: 1, agent: 'claude-code', event, seq: String(BigInt(at) * 1_000_000n), id, pid: process.pid, ppid: hub.agent.pid, matched: [],
    payload: { session_id: s.id, cwd: s.cwd, transcript_path: s.transcript, hook_event_name: event, permission_mode: 'default', ...extra } };
  const sock = net.connect(hub.socket);
  let helloed = false;
  const got: Obj[] = [];
  const done = new Promise<HookSent>((resolve) => {
    lines(sock, (l) => {
      if (!helloed) { helloed = true; sock.write(`${JSON.stringify(request)}\n`); return; }
      got.push(l);
      if ('exit' in l || 'error' in l) { sock.destroy(); resolve({ id, lines: got }); }
    });
    sock.on('error', () => resolve({ id, lines: got }));
    sock.on('close', () => resolve({ id, lines: got }));
  });
  return within(done, 60_000).then((r) => {
    sock.destroy();
    if (!r || !r.lines.some((l) => 'exit' in l)) throw Error(`BLOCKED: the hub gave ${event} of ${s.id} no reply: ${JSON.stringify(r?.lines ?? got).slice(0, 600)}`);
    return r;
  });
}

function entry(s: Session, line: Obj): void {
  appendFileSync(s.transcript, `${JSON.stringify({ parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, userType: 'external', entrypoint: 'cli', ...line })}\n`);
}

export function typedInTerminal(hub: Hub, s: Session, words: string, at: number = Date.now()): Promise<HookSent> {
  const promptId = randomUUID();
  entry(s, { type: 'user', promptId, message: { role: 'user', content: words }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  return hook(hub, s, 'UserPromptSubmit', { prompt: words, prompt_id: promptId }, at);
}

export function wakeTurn(hub: Hub, s: Session, waiterText: string): Promise<HookSent> {
  const prompt = `<task-notification>\n<summary>Stop hook feedback</summary>\n</task-notification>\n<system-reminder>\nStop hook blocking error from command "Stop": ${waiterText.replace(/\n+$/, '')}\n\n</system-reminder>`;
  const promptId = randomUUID();
  appendFileSync(s.transcript, `${JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: new Date().toISOString(), sessionId: s.id, content: prompt })}\n`);
  entry(s, { type: 'user', promptId, message: { role: 'user', content: prompt } });
  return hook(hub, s, 'UserPromptSubmit', { prompt, prompt_id: promptId });
}

export async function idleSession(hub: Hub): Promise<Session> {
  const s = newSession(hub);
  const at = Date.now();
  await hook(hub, s, 'SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }, at - 2000);
  const question = 'What does the upload step do when the network drops?';
  const first = randomUUID();
  entry(s, { type: 'user', promptId: first, message: { role: 'user', content: question }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  await hook(hub, s, 'UserPromptSubmit', { prompt: question, prompt_id: first }, at - 1000);
  await hook(hub, s, 'Stop', { prompt_id: first, stop_hook_active: false, last_assistant_message: 'It sends the file once and stops on the first error.' });
  return s;
}

let waiters = 0;

export function waiter(hub: Hub, s: Session): { sent: Promise<void>; woken: Promise<Obj | undefined>; end: () => void } {
  const key = ++waiters;
  const hello = JSON.stringify({ v: 1, hello: 'waiter', session: s.id });
  const request = JSON.stringify({ v: 1, id: 1, method: 'session.wait', params: { session: s.id, cwd: s.cwd, since: Date.now() } });
  let markSent: () => void = () => undefined;
  const sent = new Promise<void>((resolve) => { markSent = resolve; });
  const woken = new Promise<Obj | undefined>((resolve) => {
    const heard = (m: Obj): void => {
      if (m.key !== key) return;
      if (m.exit) { hub.agent.off('message', heard); markSent(); resolve(undefined); return; }
      const l = JSON.parse(String(m.line)) as Obj;
      if (l.sent) markSent();
      if (l.reply) { hub.agent.off('message', heard); markSent(); resolve((l.reply.result ?? l.reply.error) as Obj); }
    };
    hub.agent.on('message', heard);
  });
  hub.agent.send({ key, waiter: WAITER, socket: hub.socket, hello, request });
  return { sent, woken, end: () => { if (hub.agent.connected) hub.agent.send({ end: key }); } };
}

export function sendNote(hub: Hub, s: Session, text: string, request: string): Promise<Obj> {
  return call(hub, 'app', 'session.note', { session: s.id, text, request });
}

export const asks = (events: readonly Obj[]): Obj[] => events.filter((e) => e.kind === 'user.ask');
export const carrying = (events: readonly Obj[], words: string): Obj[] => asks(events).filter((e) => String(e.data?.text ?? '').includes(words));
export const shown = (events: readonly Obj[]): string => events.map((e) => `${String(e.kind)}#${String(e.id)} ${JSON.stringify(e.data)}`).join('; ').slice(0, 2000) || 'none';

export async function appAsk(hub: Hub, words: string, request: string): Promise<{ ask: Obj | undefined; seen: Obj[] }> {
  const ask = await pollUntil(async () => carrying(await allEvents(hub), words).find((e) => e.data.from === 'app' && e.data.request === request), 15_000);
  return { ask, seen: carrying(await allEvents(hub), words) };
}

export async function taskOpenedBy(hub: Hub, ask: Obj): Promise<Obj | undefined> {
  const refs = Array.isArray(ask.data?.tasks) ? (ask.data.tasks as string[]) : [];
  if (!refs.length) return undefined;
  return pollUntil(async () => (await allEvents(hub)).find((e) => e.kind === 'task.created' && refs.includes(String(e.data?.task_ref))), 15_000);
}
