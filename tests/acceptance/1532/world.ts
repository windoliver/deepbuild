import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };
export interface Ev { id: string; kind: string; ts: number; session: string | null; verified: boolean; data: Obj }
export interface World { home: string; root: string; socket: string; hub: ChildProcess; said: () => string; ahead: number; witnesses: number }

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const ACCOUNT = '0a1532c0-de15-4a11-9c0d-acc0ffee1532';
export const HUB_ANSWERS = 30 * SECOND;
export const RESUMES_WITHIN = 60 * SECOND;
const DRAFTED_ASK_SETTINGS = { asks: {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
} };

export const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
export const objOf = (value: Json | undefined): Obj => (isObj(value) ? value : {});
export const listOf = (value: Json | undefined): Json[] => (Array.isArray(value) ? value : []);
export const shown = (value: unknown): string => JSON.stringify(value);
export const clockTime = (at: number): string => new Date(at).toISOString();

export async function until<T>(probe: () => T | undefined | false | null | Promise<T | undefined | false | null>, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const got = await probe();
    if (got) return got;
    if (Date.now() >= end) return undefined;
    // deadline: spaces the polls of a wait for an observed event, which `ms` bounds.
    await new Promise((polled) => { setTimeout(polled, 25); });
  }
}

const worlds: World[] = [];
const openConversations = new Set<Conversation>();
export const standIns = new Set<ChildProcess>();
const ended = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;

function sealedEnvironment(home: string, extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|HTTPS?_PROXY|https?_proxy|GH_TOKEN|GITHUB_TOKEN|NODE_OPTIONS|VITEST)/.test(key)) env[key] = value;
  }
  return { ...env, HOME: home, PATH: [dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'), LC_ALL: 'C', ...extra };
}

export async function world(options: { plant?: string } = {}): Promise<World> {
  const home = realpathSync(mkdtempSync('/tmp/dh1532-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(root, 'config.json'), JSON.stringify(DRAFTED_ASK_SETTINGS));
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'you@example.test' } }));
  const hub = spawn(process.execPath, [CLI, 'hub', 'run'], {
    env: sealedEnvironment(home, { DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_VERDICT: '1', ...(options.plant ? { DEEP_HUB_PLANT: options.plant } : {}) }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let ready = false;
  let output = '';
  hub.stdout!.on('data', (chunk: Buffer) => { ready = true; output += chunk.toString(); });
  hub.stderr!.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  const w: World = { home, root, socket: join(root, 'hub.sock'), hub, said: () => output.split(home).join('~'), ahead: 0, witnesses: 0 };
  worlds.push(w);
  await until(() => ready || ended(hub), MINUTE);
  if (ready) return w;
  if (options.plant && w.said().includes('names no planted program')) {
    expect.fail(`the hub plants no wrong program ${options.plant} (DEEP_HUB_PLANT, listed in packages/hub/src/plant.ts): ${w.said().split('\n').find((line) => line.trimStart().startsWith('Error: DEEP_HUB_PLANT='))?.trim()}`);
  }
  throw Error(`BLOCKED: deep hub run was not ready within 60 s: ${w.said().slice(-2000)}`);
}

export async function cleanup(): Promise<void> {
  for (const talk of [...openConversations]) talk.end();
  for (const w of worlds) if (!ended(w.hub)) w.hub.kill('SIGTERM');
  for (const child of standIns) child.kill('SIGTERM');
  await until(() => worlds.every((w) => ended(w.hub)), HUB_ANSWERS);
  for (const w of worlds) if (!ended(w.hub)) w.hub.kill('SIGKILL');
  for (const w of worlds.splice(0)) rmSync(w.home, { recursive: true, force: true });
  standIns.clear();
}

export interface Conversation { heard: Obj[]; heardAt: number[]; over: () => boolean; end: () => void }

export function converse(w: World, says: Obj[]): Conversation {
  const sock = net.connect(w.socket);
  const heard: Obj[] = [];
  const heardAt: number[] = [];
  const queued = [...says];
  let buffered = '';
  let over = false;
  sock.on('data', (chunk: Buffer) => {
    buffered += chunk.toString();
    for (let at = buffered.indexOf('\n'); at >= 0; at = buffered.indexOf('\n')) {
      const line: unknown = JSON.parse(buffered.slice(0, at));
      buffered = buffered.slice(at + 1);
      if (isObj(line)) { heard.push(line); heardAt.push(hubClock(w)); }
      const next = queued.shift();
      if (next) sock.write(`${JSON.stringify(next)}\n`);
    }
  });
  sock.on('error', () => { over = true; });
  sock.on('close', () => { over = true; });
  const talk: Conversation = { heard, heardAt, over: () => over, end: () => { over = true; sock.destroy(); openConversations.delete(talk); } };
  openConversations.add(talk);
  return talk;
}

export async function heardFrom(w: World, says: Obj[], answer: (line: Obj) => boolean, what: string): Promise<Obj> {
  const talk = converse(w, says);
  await until(() => talk.heard.some(answer) || talk.over(), HUB_ANSWERS);
  talk.end();
  const line = talk.heard.find(answer);
  if (!line) throw Error(`BLOCKED: the hub gave no answer to ${what} within 30 s: it said ${shown(talk.heard).split(w.home).join('~')}`);
  return line;
}

const controlHello = (w: World): Obj => ({ v: 1, hello: 'cli', token: readFileSync(join(w.root, 'control.token'), 'utf8').trim() });
export const controlRequest = (w: World, method: string, params: Obj): Obj[] => [controlHello(w), { v: 1, id: 'c1', method, params }];

export async function call(w: World, method: string, params: Obj = {}): Promise<Obj> {
  const reply = await heardFrom(w, controlRequest(w, method, params), (line) => line.id === 'c1', method);
  if (reply.error !== undefined) throw Error(`BLOCKED: the hub refused ${method}: ${shown(reply.error).split(w.home).join('~')}`);
  return objOf(reply.result);
}

export const hubClock = (w: World): number => Date.now() + w.ahead;

export async function clockMovedTo(w: World, at: number): Promise<void> {
  const before = Number((await call(w, 'test.clock', { advance_ms: 0 })).now);
  const step = Math.max(0, Math.ceil(at - before));
  w.ahead += step;
  await call(w, 'test.clock', { advance_ms: step });
}

export async function recorded(w: World, kinds: string[], session?: string): Promise<Ev[]> {
  const found: Ev[] = [];
  for (let after = 0; ;) {
    const page = await call(w, 'events.read', { after, limit: 1000, kinds });
    const events = listOf(page.events).filter(isObj);
    for (const e of events) {
      found.push({ id: String(e.id), kind: String(e.kind), ts: Number(e.ts), session: typeof e.session === 'string' ? e.session : null, verified: e.verified === true, data: objOf(e.data) });
    }
    if (events.length < 1000) return session === undefined ? found : found.filter((e) => e.session === session);
    after = Number(page.log_pos);
  }
}

export async function openUnblockAsks(w: World): Promise<string[]> {
  const rows = listOf((await call(w, 'inbox.read')).asks).filter(isObj);
  return rows.filter((row) => row.kind === 'unblock' && row.closed_at === null).map((row) => String(row.ask));
}

export async function pageEvents(w: World, session: string): Promise<Obj[]> {
  return listOf((await call(w, 'session.page', { session })).events).filter(isObj);
}

function leavesOf(path: string, value: Json | undefined): string[] {
  if (Array.isArray(value)) return value.flatMap((item, at) => leavesOf(`${path}.${at}`, item));
  if (isObj(value)) return Object.entries(value).flatMap(([key, item]) => leavesOf(`${path}.${key}`, item));
  return value === undefined || value === null ? [] : [`${path}: ${String(value)}`];
}

export async function pageLines(w: World, session: string): Promise<string[]> {
  const read = await call(w, 'rows.read', { detail: true });
  const row = listOf(read.rows).filter(isObj).find((r) => r.id === `session:${session}`);
  return [...leavesOf('page', await pageEvents(w, session)), ...leavesOf('row', row), ...leavesOf('row.detail', objOf(read.detail)[`session:${session}`])].map((line) => line.split(w.home).join('~'));
}
