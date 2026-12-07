import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { childEnv } from '../16/helpers.ts';
import { probeBinary } from '../1454/helpers.ts';
import { cleanup, Confirmer, confirmEnv, installedRoot, makeHome, own, REPO, run, startHub, stopHub, tempDir, type Hub, type HubOptions, type Line } from '../34/helpers.ts';

export { cleanup, Confirmer, confirmEnv, installedRoot, makeHome, startHub, stopHub, tempDir, type Hub, type HubOptions, type Line };

export const ID = {
  restart: '#1578.c927f390',
  powerCut: '#1578.004257b2',
  fold: '#1578.38648fb9',
  budget: '#1578.dde221e3',
  card: '#1578.1873d0ea',
  silent: '#1578.a8dc72e9',
} as const;

export const PLANT = 'fold-on-window-thread';
export const TICK_MS = 250;
export const FRAME_MS = 100;
export const BIG = 1_000_000;
export const CARD_RECORD = 200_000;
export const SMALL = 1_000;
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const APP = join(TARGET, 'debug', 'deep-app');

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
const POLL_MS = 50;
export const poll = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, POLL_MS)); // deadline: one poll inside a wait its caller bounds

let built: Promise<void> | undefined;
export function binaries(): Promise<void> {
  built ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the app's window runs on macOS only; this is ${process.platform}`);
    const r = await run('cargo', ['build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app', '-p', 'deep-hook', '--bin', 'deep-hook', '--features', 'deep-app/env-plants,deep-app/test-confirm'], { timeoutMs: 3_600_000 });
    if (r.code !== 0 || !existsSync(APP)) blocked(`deep-app can't be built: ${r.stderr.split('\n').filter((l) => /^error/.test(l)).slice(0, 8).join('\n') || r.stderr.slice(-1500)}`);
  })();
  return built;
}

export function referenceMac(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const macs = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];
  const model = spawnSync('/usr/sbin/sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim();
  return macs.includes(model) ? null : `not a reference Mac: ${model || 'unknown model'} (crates/deep-show/reference-macs.json lists ${macs.join(', ')})`;
}

interface Filled { home: string; root: string; events: number; end: number }
export async function fillerRecord(events: number): Promise<Filled> {
  const home = makeHome();
  const root = installedRoot(home);
  const first = await startHub({ home, env: confirmEnv(new Confirmer()) });
  await stopHub(first);
  const db = new DatabaseSync(join(root, 'ledger.db'));
  try {
    const top = Number((db.prepare('SELECT coalesce(max(log_pos), 0) AS m FROM events').get() as { m: number }).m);
    const who = (db.prepare('SELECT actor, scope FROM events ORDER BY log_pos LIMIT 1').get() as { actor: string; scope: string } | undefined) ?? { actor: 'you', scope: 'you' };
    const ts0 = Date.now() - events - 60_000;
    db.exec('BEGIN');
    db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
      INSERT INTO events (id, log_pos, v, ts, writer, actor, scope, kind, data, hash)
      SELECT printf('01KB1578FX%016d', i), ? + i, 1, ? + i, 'core', ?, ?, 'machine.slept',
        json_object('from', ? + i, 'to', ? + i + 1, 'slept_ms', 1), printf('%064d', i) FROM n`).run(events, top, ts0, who.actor, who.scope, ts0, ts0);
    const end = top + events;
    const put = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
    put.run('log_block_end', String(end + 1));
    put.run('durable', String(end));
    db.exec('COMMIT');
    return { home, root, events, end };
  } finally {
    db.close();
  }
}

export interface Call { at: number; conn: number; method?: string | undefined; params?: Line | undefined; hello?: string | undefined }
export interface Relay { path: string; calls: Call[]; heard: () => number; conns: { n: number; at: number }[]; close(): Promise<void> }
export function relay(target: string): Promise<Relay> {
  const path = join(tempDir(), 'r.sock');
  const calls: Call[] = [];
  const conns: { n: number; at: number }[] = [];
  const open = new Set<net.Socket>();
  let heard = 0;
  const server = net.createServer((app) => {
    const n = conns.length + 1;
    conns.push({ n, at: Date.now() });
    open.add(app);
    const hub = net.connect(target);
    open.add(hub);
    let buffer = '';
    app.setEncoding('utf8').on('data', (text: string) => {
      buffer += text;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        try {
          const said = JSON.parse(line) as Line;
          calls.push({ at: Date.now(), conn: n, method: said.method as string | undefined, params: said.params as Line | undefined, hello: said.hello as string | undefined });
        } catch {
          calls.push({ at: Date.now(), conn: n, method: '(not JSON)' });
        }
      }
      hub.write(text);
    });
    hub.on('data', (bytes: Buffer) => {
      for (const m of bytes.toString('utf8').matchAll(/"log_pos":(\d+)/g)) heard = Math.max(heard, Number(m[1]));
      app.write(bytes);
    });
    const end = () => { app.destroy(); hub.destroy(); open.delete(app); open.delete(hub); };
    hub.on('error', end).on('close', end);
    app.on('error', end).on('close', end);
  });
  return new Promise((resolve) => server.listen(path, () => resolve({
    path, calls, conns, heard: () => heard,
    close: () => new Promise<void>((done) => { for (const s of open) s.destroy(); server.close(() => done()); }),
  })));
}

export const fromZero = (c: Call): boolean => c.method === 'events.read' && Number(c.params?.after ?? 0) === 0;
export const isRead = (c: Call): boolean => typeof c.method === 'string' && c.method.endsWith('.read');
export function counts(calls: readonly Call[]): { fromZero: number; reads: number; eventsRead: number; calls: number; byMethod: { [m: string]: number } } {
  const byMethod: { [m: string]: number } = {};
  for (const c of calls) if (c.method) byMethod[c.method] = (byMethod[c.method] ?? 0) + 1;
  return { fromZero: calls.filter(fromZero).length, reads: calls.filter(isRead).length, eventsRead: calls.filter((c) => c.method === 'events.read').length, calls: calls.filter((c) => c.method).length, byMethod };
}

const QUIET_MS = 3000;
const SETTLE_MS = 900_000;
export async function settled(r: Relay, since: number, what: string): Promise<number> {
  const deadline = Date.now() + SETTLE_MS; // deadline: bounds the wait for the app to catch up with the hub, BLOCKED past it
  for (;;) {
    const after = r.calls.filter((c) => c.at >= since);
    const subscribed = after.some((c) => c.method === 'stream.subscribe');
    const last = after.filter((c) => isRead(c) || c.method === 'stream.subscribe').reduce((m, c) => Math.max(m, c.at), since);
    const now = Date.now();
    if (subscribed && now - last >= QUIET_MS) return last;
    if (now > deadline) blocked(`${what}: the app ${subscribed ? 'kept reading' : 'never subscribed through the relay'} for ${SETTLE_MS / 1000} s (${after.length} calls since)`);
    await poll();
  }
}

export interface Window { child: ChildProcess; pid: number; err: () => string; stop(): Promise<void> }
export function appConfig(home: string, address: string): void {
  const root = installedRoot(home);
  mkdirSync(join(root, 'app'), { recursive: true });
  const file = join(root, 'config.json');
  const config = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Line : {};
  writeFileSync(file, `${JSON.stringify({ ...config, hub: { ...(config.hub ?? {}), address: `unix:${address}` }, language: 'en' })}\n`);
  writeFileSync(join(root, 'setup-finished.json'), '{}\n');
}

function launched(binary: string, args: string[], home: string, env: Record<string, string | undefined>): Window {
  const child = spawn(binary, args, { cwd: REPO, env: childEnv(home, { DEEP_APP_NOTIFICATION_SETTING: 'denied', ...env }), stdio: ['ignore', 'ignore', 'pipe'] });
  own(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-20_000); });
  return {
    child, pid: child.pid!, err: () => err,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill('SIGTERM');
      const deadline = Date.now() + 5000; // deadline: bounds the wait for the window's process to end before SIGKILL
      while (child.exitCode === null && child.signalCode === null && Date.now() < deadline) await poll();
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    },
  };
}

export function launchApp(home: string, o: { plant?: string; confirm?: string } = {}): Window {
  return launched(APP, [], home, { DEEP_HUB_PLANT: o.plant, DEEP_APP_TEST_CONFIRM: o.confirm ?? join(home, 'no-confirm') });
}

export async function axProbe(): Promise<string> {
  return probeBinary();
}
export async function names(probe: string, pid: number): Promise<string[]> {
  const r = await run(probe, ['tree', String(pid)], { timeoutMs: 60_000 });
  if (r.code !== 0) return [];
  const all = (n: { name: string; children: unknown[] }): string[] => [n.name, ...(n.children as { name: string; children: unknown[] }[]).flatMap(all)];
  const tree = JSON.parse(r.stdout) as { windows: { tree: { name: string; children: unknown[] } }[]; menu: string[] };
  return [...tree.windows.flatMap((w) => all(w.tree)), ...tree.menu].filter(Boolean);
}
export async function press(probe: string, pid: number, text: string, role?: string): Promise<{ pressed: boolean; ms: number; said: string }> {
  const t0 = performance.now();
  const r = await run(probe, ['press', String(pid), text, ...(role ? [role] : [])], { timeoutMs: 60_000 });
  const ms = performance.now() - t0;
  let pressed = false;
  try { pressed = Boolean((JSON.parse(r.stdout) as { pressed?: boolean }).pressed); } catch { pressed = false; }
  return { pressed, ms, said: r.stdout.trim() || r.stderr.trim() };
}

export function tellApp(home: string, line: string): Promise<{ reply: string; ms: number }> {
  const t0 = performance.now();
  return new Promise((resolve, reject) => {
    const socket = net.connect(join(installedRoot(home), 'app.sock'));
    let reply = '';
    const timer = setTimeout(() => { socket.destroy(); reject(Error(`BLOCKED: the app didn't answer "${line}" on its socket in 120 s`)); }, 120_000); // deadline: bounds one call to the app's socket, BLOCKED past it
    socket.on('connect', () => socket.write(`${line}\n`));
    socket.setEncoding('utf8').on('data', (d: string) => {
      reply += d;
      if (reply.includes('\n')) { clearTimeout(timer); socket.destroy(); resolve({ reply: reply.trim(), ms: performance.now() - t0 }); }
    });
    socket.on('error', (e) => { clearTimeout(timer); reject(Error(`BLOCKED: the app's socket: ${e.message}`)); });
  });
}

export async function waitFor<T>(probe: () => T | undefined | false | Promise<T | undefined | false>, ms: number, what: string): Promise<T> {
  const deadline = Date.now() + ms; // deadline: bounds a wait for a condition, BLOCKED past it
  for (;;) {
    const got = await probe();
    if (got) return got;
    if (Date.now() > deadline) blocked(`waited ${ms / 1000} s for ${what}`);
    await poll();
  }
}

interface Stack { samples: number; frames: string[] }
export interface Sampled { total: number; idle: number; blocked: Stack[]; busy: Stack[]; file: string }
const WAITS = /^(?:__recvfrom|recvfrom|__recvmsg|recvmsg|read|__read_nocancel|__pread|poll|__poll|select|__select|__select_nocancel|__connect|connect|__connect_nocancel|__psynch_cvwait|__psynch_mutexwait|semaphore_wait_trap|semaphore_timedwait_trap|__semwait_signal|__semwait_signal_nocancel|nanosleep|__ulock_wait2?|kevent|kevent64|kevent_id|__wait4|mach_msg2?_trap|mach_msg_overwrite)\b/;
const IDLE = /__CFRunLoopServiceMachPort/;
const clean = (name: string): string => name.replace(/::h[0-9a-f]{16}$/, '').replace(/^_?<(.+) as .+>(::.*)$/, '$1$2');

function parseSample(text: string, file: string): Sampled | string {
  const graph = text.split('\nCall graph:\n')[1];
  if (!graph) return `sample's report has no call graph:\n${text.slice(0, 600)}`;
  const threads = graph.split(/\n(?=\s{4}\d+ Thread_)/);
  const main = threads.find((t) => /com\.apple\.main-thread|Thread_\d+: main\b/.test(t.split('\n')[0] ?? ''));
  if (!main) return `sample's report names no main thread:\n${graph.slice(0, 600)}`;
  const lines = main.split('\n');
  const total = Number(/^\s*(\d+) Thread_/.exec(lines[0] ?? '')?.[1] ?? 0);
  const nodes: { depth: number; count: number; name: string }[] = [];
  for (const line of lines.slice(1)) {
    const m = /^([\s+!:|]*)(\d+) (.+?)(?:\s+\(in [^)]*\).*)?$/.exec(line);
    if (!m) break;
    nodes.push({ depth: m[1]!.length, count: Number(m[2]), name: clean(m[3]!.trim()) });
  }
  const path: { depth: number; name: string }[] = [];
  const out: Sampled = { total, idle: 0, blocked: [], busy: [], file };
  nodes.forEach((node, i) => {
    while (path.length && path[path.length - 1]!.depth >= node.depth) path.pop();
    path.push({ depth: node.depth, name: node.name });
    let children = 0;
    const child = nodes[i + 1] && nodes[i + 1]!.depth > node.depth ? nodes[i + 1]!.depth : -1;
    for (let j = i + 1; j < nodes.length && nodes[j]!.depth > node.depth; j++) if (nodes[j]!.depth === child) children += nodes[j]!.count;
    const own = node.count - children;
    if (own <= 0) return;
    const names = path.map((p) => p.name);
    if (names.some((n) => IDLE.test(n))) out.idle += own;
    else if (WAITS.test(node.name)) out.blocked.push({ samples: own, frames: names });
    else out.busy.push({ samples: own, frames: names });
  });
  return out;
}

export function sampleMain(pid: number, seconds: number): { attached: Promise<void>; done: Promise<Sampled | string> } {
  const file = join(tempDir(), 'sample.txt');
  const child = spawn('/usr/bin/sample', [String(pid), String(seconds), '1', '-mayDie', '-file', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  let said = '';
  let attach: () => void = () => undefined;
  const attached = new Promise<void>((resolve) => { attach = resolve; });
  const hear = (d: string): void => { said += d; if (/Sampling process/.test(said)) attach(); };
  child.stdout!.setEncoding('utf8').on('data', hear);
  child.stderr!.setEncoding('utf8').on('data', hear);
  const done = new Promise<Sampled | string>((resolve) => child.on('close', (code) => {
    attach();
    if (!existsSync(file)) return resolve(`sample exited ${code}: ${said.slice(0, 400)}`);
    void run('/usr/bin/c++filt', [], { input: readFileSync(file, 'utf8'), timeoutMs: 120_000 }).then((r) => resolve(parseSample(r.code === 0 && r.stdout ? r.stdout : readFileSync(file, 'utf8'), file)));
  }));
  return { attached, done };
}

const OURS = /^(?:deep_app|deep_replica|deep_live)::/;
export function theCall(stacks: readonly Stack[]): string {
  const by = new Map<string, number>();
  for (const s of stacks) {
    const ours = s.frames.filter((f) => OURS.test(f));
    const key = ours.length ? ours.slice(-3).reverse().join(' <- ') : (s.frames.slice(-2).reverse().join(' <- ') || 'an unnamed frame');
    by.set(key, (by.get(key) ?? 0) + s.samples);
  }
  const [name, n] = [...by].sort((a, b) => b[1] - a[1])[0] ?? ['nothing', 0];
  return `${name} (${n} samples)`;
}
const sum = (stacks: readonly Stack[]): number => stacks.reduce((n, s) => n + s.samples, 0);

const drawing = (x: Stack): boolean => x.frames.some((f) => DRAW.test(f));
const DRAW = /::Window::draw\b|::Window::present\b/;
export function judgeFold(s: Sampled): string[] {
  const held = [...s.blocked, ...s.busy].filter((x) => !drawing(x));
  const n = sum(held);
  const share = s.total ? n / s.total : 1;
  const failures: string[] = [];
  if (share > 0.05) failures.push(`during the forced fold the window's thread was held off its run loop, outside drawing, in ${n} of ${s.total} samples (${(share * 100).toFixed(1)}%), so more than 5% of its frames wait over ${FRAME_MS} ms: it was in ${theCall(held)}`);
  const waits = s.blocked.filter((x) => !drawing(x));
  const waited = sum(waits);
  if (waited >= FRAME_MS) failures.push(`during the forced fold the window's thread waited ${waited} ms in a blocking call, in ${theCall(waits)}`);
  return failures;
}

export async function stepStall(pid: number, step: () => Promise<void>): Promise<{ held: number; call: string; total: number }> {
  const sampling = sampleMain(pid, 2);
  await sampling.attached;
  await step();
  const s = await sampling.done;
  if (typeof s === 'string') return blocked(`the window's thread can't be sampled: ${s}`);
  const held = [...s.blocked, ...s.busy].filter((x) => !drawing(x));
  return { held: sum(held), call: theCall(held), total: s.total };
}

export function judgeSilent(s: Sampled): string[] {
  const waits = s.blocked.filter((x) => !drawing(x));
  const waited = sum(waits);
  return waited >= FRAME_MS ? [`with the hub not answering, the window's thread waited ${waited} of ${s.total} sampled ms in a blocking call, so a frame waited over ${FRAME_MS} ms: the call is ${theCall(waits)}`] : [];
}

export function p95(xs: readonly number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)] ?? Number.NaN;
}

export function say(o: unknown): void {
  console.log(`#1578 reading: ${JSON.stringify(o)}`);
}

export function noFailures(failures: string[]): void {
  expect(failures, failures.join('; ')).toEqual([]);
}
