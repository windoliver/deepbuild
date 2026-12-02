import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { openRecord, type Connection } from '../../../packages/record/src/index.ts';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import {
  allEvents, childEnv, cleanup as cleanup16, control, deep, makeHome, NODE, own, REPO, run, setAddress, sleep, startHub, stopHub, tempDir, ulid,
  type Ev, type Hub, type Line,
} from '../16/helpers.ts';

export { sleep, type Ev, type Line };

export const SECOND = 1000;
export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
export const SUITE = new URL('.', import.meta.url).pathname;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const said = (v: unknown, n = 300): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

export const ID = {
  undo: '#1806.fc6572f5',
  receipt: '#1806.c8f1990a',
  change: '#1806.218e465d',
  default: '#1806.2c23cbcc',
  order: '#1806.c76fff8a',
  send: '#1806.36e47986',
  unsent: '#1806.28a2fce5',
  usage: '#1806.dd8dcf48',
  terminal: '#1806.95342ba1',
  press: '#1806.32f4ec9d',
  elsewhere: '#1806.9233b91a',
  shown: '#1806.9a2ae893',
} as const;

export const PLANT = {
  undoCardOnly: 'undo-resets-card-only',
  dropsClosedCard: 'shell-drops-closed-card',
  readsRecordOnce: 'reads-record-once',
  defaultInHours: 'default-in-hours',
  undoneAfterAllow: 'undone-row-after-allow',
  debugForm: 'answer-error-debug-form',
  pollOutlivesView: 'terminal-poll-outlives-view',
  readsOnlyClosed: 'closed-card-reads-only-closed',
} as const;

export async function cleanup(): Promise<void> {
  await cleanup16();
}

const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const BIN = join(tmpdir(), `da1806-bin-${userInfo().uid}-${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`);
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts', 'brand', 'adapters', 'packages/contracts/schemas'];
function newestMtime(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => n !== 'target' && n !== 'node_modules' && n !== '.git').reduce((m, n) => Math.max(m, newestMtime(join(path, n))), s.mtimeMs);
}
let sources: number | undefined;
const fresh = (file: string): boolean => existsSync(file) && statSync(file).mtimeMs > (sources ??= Math.max(...SOURCES.map((p) => newestMtime(join(REPO, p)))));
const q = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;
async function throttled(script: string, what: string): Promise<void> {
  if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
  const r = await run(NODE, ['scripts/throttle.mjs', 'build', '--wait', '240', '--', '/bin/sh', '-c', script], { env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, timeoutMs: 480 * MINUTE });
  if (r.code !== 0) blocked(`the build of ${what} failed (exit ${r.code}): ${(r.stderr || r.stdout).slice(-2000)}`);
}
const HOOK = join(TARGET, 'debug', 'deep-hook');
const APP = join(BIN, 'deep-app-plants');
const DRIVE = join(BIN, 'deep-drive-plants');
const APP_CARGO = 'cargo build --locked -q -p deep-app --bin deep-app';
const DRIVE_CARGO = 'cargo build --locked -q -p deep-replica --bin deep-drive';
let builds: Promise<void> | undefined;
const allBuilt = (): Promise<void> => (builds ??= [HOOK, APP, DRIVE].every(fresh) ? Promise.resolve() : throttled([
  `mkdir -p ${q(BIN)}`,
  'cargo build --locked -q -p deep-hook --bin deep-hook',
  `${DRIVE_CARGO} --features env-plants,deep-app/test-confirm`, `cp ${q(join(TARGET, 'debug', 'deep-drive'))} ${q(DRIVE)}`,
  `${APP_CARGO} --features env-plants,test-confirm,test-secrets`, `cp ${q(join(TARGET, 'debug', 'deep-app'))} ${q(APP)}`,
  DRIVE_CARGO, APP_CARGO,
].join(' && '), 'deep-hook, and deep-drive and deep-app with env-plants and their stand-ins'));
const hookBuilt = (): Promise<void> => allBuilt();
export const appBin = (): Promise<string> => allBuilt().then(() => APP);
export const driveBin = (): Promise<string> => allBuilt().then(() => DRIVE);
function needCli(): void {
  if (!existsSync(join(REPO, 'packages/cli/dist/main.js'))) blocked('the CLI isn\'t built: run npm ci and npm run build --workspaces');
}

export const NOW = 1_800_000_000_000;
export const PROJECT = 'shop';
const who = { actor: 'you', scope: 'you' };
const example = (source: string): Line => (askSources().find((r) => r.source === source)?.fixture.ask ?? blocked(`ask.sources has no row ${source}`)) as Line;
const sourceOf: Record<AskKind, string> = { taste: 'deep_ask.taste', choice: 'deep_ask.choice', authority: 'effect.push' };
export type AskKind = 'taste' | 'choice' | 'authority';
export interface Option { id: string; label: string; decision: 'none' | 'allow' | 'deny' }
export interface Step { does: string; changes: string[]; undo: string; public: boolean; cost: number }
export interface AskSpec {
  key: string;
  title: string;
  kind: AskKind;
  question: string;
  options: Option[];
  recommended: string | null;
  default: string;
  due: number;
  pinned?: { kind: 'commit' | 'evidence'; ref: string };
  steps?: Step[];
  defaulted?: boolean;
}
export interface Ask { key: string; handle: string; ulid: string; session: string; question: string; options: Option[]; deadline: number; spec: AskSpec }
export interface World { home: string; hub: Hub; asks: Record<string, Ask>; sessions: string[]; repo: string; start: number }

export const TASTE: Pick<AskSpec, 'kind' | 'options' | 'recommended' | 'default'> = {
  kind: 'taste', options: [{ id: 'blue', label: 'Blue header', decision: 'none' }, { id: 'green', label: 'Green header', decision: 'none' }], recommended: 'blue', default: 'blue',
};
export const CHOICE: Pick<AskSpec, 'kind' | 'options' | 'recommended' | 'default'> = {
  kind: 'choice', options: [{ id: 'sqlite', label: 'SQLite', decision: 'none' }, { id: 'files', label: 'Plain files', decision: 'none' }], recommended: 'sqlite', default: 'sqlite',
};
export const PUSH_STEP: Step = { does: 'git push origin main', changes: ['origin/main'], undo: "can't be undone", public: true, cost: 0 };
export const APPROVAL: Pick<AskSpec, 'kind' | 'options' | 'recommended' | 'default' | 'steps'> = {
  kind: 'authority', options: [{ id: 'approve', label: 'Push it', decision: 'allow' }, { id: 'decline', label: 'Hold the push', decision: 'deny' }], recommended: null, default: 'decline', steps: [PUSH_STEP],
};

const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

export async function world(specs: readonly AskSpec[], o: { start?: number; hubClock?: number } = {}): Promise<World> {
  needCli();
  await hookBuilt();
  const home = makeHome();
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const repo = join(tempDir(), PROJECT);
  mkdirSync(repo, { recursive: true });
  const git = await run('/usr/bin/git', ['init', '-q'], { cwd: repo, env: { PATH: '/usr/bin:/bin', HOME: repo, GIT_CONFIG_NOSYSTEM: '1' } });
  if (git.code !== 0) blocked(`git init of the fixture's folder failed: ${git.stderr.slice(-200)}`);
  const start = o.start ?? Date.now() - 30 * MINUTE;
  let now = start;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  const made: Record<string, Ask> = {};
  const sessions: string[] = [];
  try {
    for (const spec of specs) {
      now += 2 * SECOND;
      const session = randomBytes(16).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
      sessions.push(session);
      const at: Connection = { writer: 'hook', ...who, session, project: PROJECT, agent: 'claude-code' } as Connection;
      await record.append(at, { v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: repo, branch: 'main', thread: session } } as never);
      now += SECOND;
      await record.append({ writer: 'app', ...who, session, project: PROJECT } as Connection, { v: 1, id: ulid(now), kind: 'task.created', ts: now, data: { task_ref: `task:${ulid(now)}`, thread: session, owner: 'you', title: spec.title } } as never);
      now += SECOND;
      const base = example(sourceOf[spec.kind]);
      const deadline = now + spec.due;
      const data: Line = {
        kind: spec.kind, may_answer: base.may_answer, question: spec.question, options: spec.options, recommended: spec.recommended, deadline, fallback: 'you', default: spec.default,
        provisional: false, owner: 'you', key: createHash('sha256').update(`${spec.kind}:${spec.question}`).digest('hex'),
        pinned_to: spec.pinned ?? (spec.kind === 'authority' ? { kind: 'commit', ref: createHash('sha1').update(spec.question).digest('hex') } : { kind: 'evidence', ref: createHash('sha256').update(spec.question).digest('hex') }),
      };
      const plan = spec.steps ? { steps: spec.steps, diff: createHash('sha256').update(spec.question).digest('hex') } : undefined;
      const conn = { writer: 'core', ...who, session, project: PROJECT } as Connection;
      const handle = await (asks.raise as (...a: unknown[]) => Promise<string>)(conn, sourceOf[spec.kind], data, plan);
      made[spec.key] = { key: spec.key, handle, ulid: handle.slice(4), session, question: spec.question, options: spec.options, deadline, spec };
      if (spec.defaulted) {
        now = deadline + SECOND;
        await asks.tick();
      }
    }
  } finally {
    await record.close();
  }
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  const confirm = join(tempDir(), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub({ home, ...(o.hubClock !== undefined ? { clock: o.hubClock } : {}), env: { DEEP_HUB_TEST_CONFIRM: confirm } }, 10 * MINUTE);
  return { home, hub, asks: made, sessions, repo, start };
}

export async function eventsOf(w: World): Promise<Ev[]> {
  const conn = await control(w.hub);
  try { return await allEvents(conn); } finally { conn.close(); }
}
export async function hubCall(w: World, method: string, params: Line): Promise<Line> {
  const conn = await control(w.hub);
  try {
    const reply = await conn.call(method, params, 60_000);
    if (reply.error) blocked(`${method} was refused: ${said(reply.error, 600)}`);
    return reply.result as Line;
  } finally { conn.close(); }
}
export async function awaitRecord<T>(w: World, pick: (events: Ev[]) => T | undefined, what: string, timeoutMs = 2 * MINUTE): Promise<T> {
  const by = Date.now() + timeoutMs;
  for (;;) {
    const found = pick(await eventsOf(w));
    if (found !== undefined) return found;
    if (Date.now() > by) blocked(`${what}: not in the hub's record after ${timeoutMs / 1000} s`);
    await sleep(400);
  }
}
export const answersTo = (events: Ev[], ask: Ask): Ev[] => events.filter((e) => e.kind === 'ask.answered' && e.subject === ask.handle);
export async function inboxRows(w: World): Promise<Line[]> {
  const r = await deep(w.home, ['inbox', '--json'], { timeoutMs: 60_000 });
  if (r.code !== 0 && r.code !== 3) blocked(`deep inbox --json exited ${r.code}: ${r.stderr.slice(-400)}`);
  return ((JSON.parse(r.stdout) as Line).rows ?? []) as Line[];
}
export async function answerFromDeep(w: World, ask: Ask, option: string): Promise<void> {
  const r = await deep(w.home, ['inbox', 'answer', ask.handle, option], { timeoutMs: 120_000 });
  if (r.code !== 0) blocked(`deep inbox answer ${ask.handle} ${option} exited ${r.code}: ${(r.stderr || r.stdout).slice(-400)}`);
}
export async function finishWorld(w: World | undefined): Promise<void> {
  if (w) await stopHub(w.hub).catch(() => undefined);
}

export interface AxNode { role: string | null; title: string | null; description: string | null; value: string | null; identifier: string | null; frame: number[]; children: AxNode[] }
export const axFlat = (n: AxNode, into: AxNode[] = []): AxNode[] => { into.push(n); for (const c of n.children ?? []) axFlat(c, into); return into; };
const clean = (t: string): string => t.normalize('NFC').replace(/\s+/g, ' ').trim();
export const axTexts = (nodes: AxNode[]): string[] => [...new Set(nodes.flatMap((n) => [n.title ?? '', n.description ?? '', n.value ?? '']).map(clean).filter(Boolean))];
export const quote = (texts: string[]): string => texts.slice(0, 16).map((t) => `"${t.slice(0, 120)}"`).join(', ') || 'nothing';
const ADDRESS = /^(ask|session|project|page)\/[^\s]+$/;
export const askAt = (a: Ask): string => `ask/${a.ulid}`;
export const REFERENCE = { width: 1512, height: 982 } as const;

let compiled: Promise<string> | undefined;
export function probeBin(): Promise<string> {
  compiled ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
    mkdirSync(BIN, { recursive: true });
    const source = join(SUITE, 'probe.swift');
    const out = join(BIN, `probe-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (!existsSync(out)) {
      const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], { timeoutMs: 10 * MINUTE });
      if (r.code !== 0) blocked(`probe.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    return out;
  })();
  return compiled;
}
async function probe<T>(...args: (string | number)[]): Promise<T> {
  const r = await run(await probeBin(), args.map(String), { timeoutMs: 60_000 });
  if (r.code !== 0) blocked(`probe ${String(args[0])} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
}
export async function realWindowAccess(screen = false): Promise<void> {
  const access = await probe<{ ax: boolean; screen: boolean; locked: boolean }>('access');
  if (!access.ax) blocked('this process has no Accessibility permission, so nothing can read the real window or press in it; grant it to the app the tests run under');
  if (screen && !access.screen) blocked('this process has no Screen Recording permission, so nothing can picture the real window; grant it to the app the tests run under');
  if (access.locked) blocked('the screen is locked, so the real window takes no press and draws nothing a person could read');
}

export interface Pressed { found: boolean; pressed?: boolean; card?: string | null }
export class App {
  private err = '';
  private constructor(readonly child: ChildProcess, readonly w: World) {
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-20_000); });
  }
  get pid(): number { return this.child.pid!; }
  get exited(): boolean { return this.child.exitCode !== null || this.child.signalCode !== null; }
  stderr(): string { return this.err.slice(-800); }
  static async launch(w: World, o: { plant?: string; theme?: 'light' | 'dark' } = {}): Promise<App> {
    await realWindowAccess();
    const bin = await appBin();
    const confirm = join(tempDir(), 'confirm');
    writeFileSync(confirm, 'confirmed\n');
    const env = { DEEP_APP_TEST_CONFIRM: confirm, DEEP_APP_TEST_SECRETS: join(tempDir(), 'secrets.json'), DEEP_HUB_PLANT: o.plant, DEEP_APP_APPEARANCE: o.theme, TZ: 'UTC' };
    const child = spawn(bin, [], { cwd: REPO, env: childEnv(w.home, env), stdio: ['ignore', 'ignore', 'pipe'] });
    own(child.pid);
    const app = new App(child, w);
    try {
      const by = Date.now() + 3 * MINUTE;
      while (!(await probe<unknown[]>('windows', app.pid)).length) {
        if (app.exited) blocked(`deep-app exited (${child.exitCode ?? child.signalCode}) before its window: ${app.stderr()}`);
        if (Date.now() > by) blocked(`deep-app showed no window in 180 s: ${app.stderr()}`);
        await sleep(300);
      }
      for (let i = 0; i < 40; i++) {
        const f = await probe<number[]>('place', app.pid, REFERENCE.width, REFERENCE.height);
        if (Math.abs((f[2] ?? 0) - REFERENCE.width) < 1 && Math.abs((f[3] ?? 0) - REFERENCE.height) < 1) break;
        await sleep(250);
      }
      await probe('front', app.pid);
      const connected = Date.now() + 2 * MINUTE;
      while (!(await app.nodes()).some((n) => n.identifier === 'list' || ADDRESS.test(n.identifier ?? ''))) {
        if (Date.now() > connected) blocked(`deep-app drew neither its list nor a page in 120 s: ${app.stderr()}`);
        await sleep(400);
      }
      return app;
    } catch (error) {
      await app.stop();
      throw error;
    }
  }
  async nodes(): Promise<AxNode[]> { return (await probe<{ tree: AxNode }[]>('tree', this.pid)).flatMap((w) => axFlat(w.tree)); }
  async address(): Promise<string | null> {
    const pages = (await this.nodes()).map((n) => n.identifier).filter((id): id is string => !!id && ADDRESS.test(id));
    return pages.length ? pages[0]! : null;
  }
  async card(): Promise<{ value: string | null; texts: string[]; nodes: AxNode[] } | null> {
    const node = (await this.nodes()).find((n) => n.identifier === 'question-card');
    if (!node) return null;
    const nodes = axFlat(node);
    return { value: node.value, texts: axTexts(nodes), nodes };
  }
  async open(address: string): Promise<void> {
    const r = await deep(this.w.home, ['open', address], { timeoutMs: 60_000 });
    if (r.code !== 0) blocked(`deep open ${address} exited ${r.code}: ${(r.stderr || r.stdout).slice(-300)}`);
  }
  async until(ok: () => Promise<boolean>, ms = 20_000): Promise<boolean> {
    const by = Date.now() + ms;
    for (;;) {
      if (await ok()) return true;
      if (Date.now() > by) return false;
      await sleep(250);
    }
  }
  async opened(a: Ask): Promise<void> {
    await this.open(askAt(a));
    if (!(await this.until(async () => (await this.address()) === askAt(a)))) blocked(`deep open ${askAt(a)} left the window on ${String(await this.address())}`);
  }
  async armed(a: Ask): Promise<void> {
    if (!(await this.until(async () => (await this.card())?.value === 'armed', 30_000))) blocked(`${a.handle}'s card never read armed in 30 s: it reads ${said((await this.card())?.value)} on ${String(await this.address())}`);
  }
  press(id: string): Promise<Pressed> { return probe('press', this.pid, id); }
  pressWhen(id: string, value: string): Promise<Pressed> { return probe('presswhen', this.pid, id, value); }
  async answer(a: Ask, option: string): Promise<Ev> {
    const pressed = await this.press(`card-option:${option}`);
    if (!pressed.found) blocked(`${a.handle}'s card has no card-option:${option} to press`);
    const by = Date.now() + 15 * SECOND;
    while (Date.now() < by) {
      const got = answersTo(await eventsOf(this.w), a)[0];
      if (got) return got;
      await sleep(500);
    }
    const order = [...a.options].sort((x, y) => Number(y.id === a.spec.recommended) - Number(x.id === a.spec.recommended));
    const digit = order.findIndex((o) => o.id === option) + 1;
    await probe('front', this.pid);
    await probe('key', this.pid, [18, 19, 20, 21][digit - 1] ?? 18);
    await probe('key', this.pid, 36);
    return awaitRecord(this.w, (all) => answersTo(all, a)[0], `the answer to ${a.handle} pressed on its card, by the press a screen reader sends and then by keys (the app's log: ${this.stderr().slice(-300)})`, MINUTE);
  }
  async capture(path: string): Promise<string> {
    const wins = await probe<{ id: number; frame: number[] }[]>('windows', this.pid);
    const win = [...wins].sort((a, b) => b.frame[2]! * b.frame[3]! - a.frame[2]! * a.frame[3]!)[0] ?? blocked('deep-app has no window to picture');
    const shot = await run('/usr/sbin/screencapture', ['-x', '-o', `-l${win.id}`, path]);
    if (shot.code !== 0 || !existsSync(path)) blocked(`screencapture of window ${win.id} failed: ${shot.stderr.slice(-300)}`);
    return sha256(readFileSync(path));
  }
  async stop(): Promise<void> {
    if (this.exited) return;
    this.child.kill('SIGTERM');
    const by = Date.now() + 5000;
    while (!this.exited && Date.now() < by) await sleep(50);
    if (!this.exited) this.child.kill('SIGKILL');
  }
}

export interface Cut { path: string; cut: boolean; close(): Promise<void> }
export function cutOnAnswer(w: World): Promise<Cut> {
  const path = join(tempDir(), 'hub.sock');
  const sockets = new Set<net.Socket>();
  const c: Cut = { path, cut: false, close: () => new Promise((resolve) => { for (const s of sockets) s.destroy(); server.close(() => resolve()); }) };
  const server = net.createServer((client) => {
    if (c.cut) { client.destroy(); return; }
    const upstream = net.connect(w.hub.socket);
    sockets.add(client); sockets.add(upstream);
    client.on('data', (d: Buffer) => {
      if (!c.cut && /"method"\s*:\s*"ask\.answer"/.test(d.toString('utf8'))) {
        c.cut = true;
        for (const s of sockets) s.destroy();
        server.close();
        return;
      }
      upstream.write(d);
    });
    upstream.on('data', (d: Buffer) => client.write(d));
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
    client.on('close', () => upstream.end());
    upstream.on('close', () => client.end());
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(path, () => { setAddress(w.home, `unix:${path}`); resolve(c); });
  });
}

export interface SNode { role: string; name: string | null; value: unknown; id?: unknown; bounds: number[]; children: SNode[] }
export const flat = (n: SNode, into: SNode[] = []): SNode[] => { into.push(n); for (const c of n.children ?? []) flat(c, into); return into; };
export const snapTexts = (nodes: SNode[]): string[] => [...new Set(nodes.flatMap((n) => [n.name ?? '', typeof n.value === 'string' ? n.value : '']).map(clean).filter(Boolean))];
export interface Seen { tree: SNode; nodes: SNode[]; address: string | null; hub: Line[] }
export const byId = (s: Seen, id: string): SNode | undefined => s.nodes.find((n) => n.id === id);
export const cardOf = (s: Seen): SNode[] => { const node = byId(s, 'question-card'); return node ? flat(node) : []; };

const FLICKS_PER_MS = 705_600;
export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Line) => void)[] = [];
  private exited = false;
  private err = '';
  now = NOW;
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Line;
        try { parsed = JSON.parse(line) as Line; } catch { parsed = { unparsed: line }; }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }
  static async on(fixture: string, o: { plant?: string; clock?: 'virtual' | 'real'; tz?: string } = {}): Promise<Replica> {
    const bin = await driveBin();
    const out = join(tempDir(), 'out');
    mkdirSync(out, { recursive: true });
    const confirm = join(tempDir(), 'confirm');
    writeFileSync(confirm, 'confirmed\n');
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: childEnv(makeHome(), { DEEP_HUB_PLANT: o.plant, DEEP_APP_TEST_CONFIRM: confirm, TZ: o.tz ?? 'UTC' }), stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    const r = new Replica(child);
    const ready = await r.next(10 * MINUTE);
    if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)} ${r.err.slice(-600)}`);
    await r.must('the launch on a copy of the record', { call: 'launch', launch: { from: 'fixture', fixture, ...(o.clock ? { clock: o.clock } : {}) } });
    return r;
  }
  private next(ms: number): Promise<Line> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }
  async must(what: string, args: Line): Promise<Line> {
    const reply = this.next(20 * MINUTE);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) blocked(`deep-drive gave no JSON reply to ${what}: ${said(got)} ${this.err.slice(-600)}`);
    if (got.ok !== true) blocked(`deep-drive refused ${what}: ${said(got.error ?? got)}`);
    return got;
  }
  async holds(id: string, value: string, ms: number): Promise<boolean> {
    const reply = this.next(ms + MINUTE);
    this.child.stdin!.write(`${JSON.stringify({ call: 'wait_for', locator: { id }, wait_for: { state: 'value', value }, timeout: ms })}\n`);
    return (await reply).ok === true;
  }
  async at(ms: number, stepMs = 100): Promise<void> {
    if (ms <= this.now) return;
    const t = Math.round((ms - NOW) * FLICKS_PER_MS);
    await this.must(`moving the replica's clock to ${ms}`, { call: 'wait_for', wait_for: { t, step_ms: stepMs }, timeout: Math.max(0, ms - NOW) + MINUTE });
    this.now = ms;
  }
  async see(): Promise<Seen> {
    const seen = await this.must('see', { call: 'see' });
    const tree = (seen.snapshot as { tree: SNode }).tree;
    return { tree, nodes: flat(tree), address: (seen.address ?? null) as string | null, hub: (Array.isArray(seen.hub) ? seen.hub : []) as Line[] };
  }
  async open(address: string): Promise<void> { await this.must(`the open of ${address}`, { call: 'open', open: { address } }); }
  async pressControl(id: string): Promise<void> { await this.must(`a press on ${id}`, { call: 'act', locator: { id }, act: { kind: 'click', source: 'hid' } }); }
  async clickAt(point: [number, number]): Promise<void> { await this.must(`a press at ${point.join(', ')}`, { call: 'act', act: { kind: 'click', point } }); }
  async type(text: string): Promise<void> { await this.must(`typing "${text}"`, { call: 'act', act: { kind: 'type', text, source: 'hid' } }); }
  async armedOn(address: string, stepMs = 100): Promise<Seen> {
    for (let i = 0; i < 60; i++) {
      const seen = await this.see();
      if (String(byId(seen, 'question-card')?.value ?? '') === 'armed') return seen;
      await this.at(this.now + stepMs, stepMs);
    }
    const seen = await this.see();
    return blocked(`the card on ${address} never read armed: it reads ${said(byId(seen, 'question-card')?.value)} on ${String(seen.address)}`);
  }
  async stop(): Promise<void> {
    try { this.child.stdin!.end(); } catch { this.exited = true; }
    const by = Date.now() + 5000;
    while (!this.exited && Date.now() < by) await sleep(20);
    if (!this.exited) try { process.kill(this.child.pid!, 'SIGKILL'); } catch { this.exited = true; }
  }
}

export async function copyRecord(w: World, pad = 0): Promise<{ file: string; last: number; events: Ev[] }> {
  const events = await eventsOf(w);
  const file = join(tempDir(), 'record.events.jsonl');
  const lines = events.map((e) => JSON.stringify({ session_id: e.session ?? '', event: e }));
  let last = Math.max(0, ...events.map((e) => e.log_pos));
  const session = w.sessions[0] ?? '';
  const ts = Math.max(...events.map((e) => e.ts));
  for (let i = 0; i < pad; i++) {
    last++;
    const kind = i % 2 ? 'tool.after' : 'tool.before';
    lines.push(JSON.stringify({ session_id: session, event: { v: 1, id: ulid(ts - pad + i), kind, log_pos: last, ts: ts - pad + i, writer: 'hook', actor: 'you', scope: 'you', session, data: { tool_name: 'Read', tool_use_id: `toolu_1806${Math.floor(i / 2)}`, tool_input: { file_path: `${w.repo}/src/f${i % 97}.ts` } }, evidence: [], verified: false } }));
  }
  writeFileSync(file, `${lines.join('\n')}\n`);
  return { file, last, events };
}
export async function replicaWorld(specs: readonly AskSpec[]): Promise<World> {
  return world(specs, { start: NOW - 20 * MINUTE, hubClock: NOW - 2 * MINUTE });
}

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const screensDir = (): string => {
  const dir = process.env.DA1806_SCREENS ?? join(tempDir(), 'screens');
  mkdirSync(dir, { recursive: true });
  return dir;
};
export const copyFile = copyFileSync;
