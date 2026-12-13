import { execFile, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openRecord } from '../../../packages/record/src/index.ts';
import { cleanup as cleanup16, makeHome, openAs, own, REPO, startHub, tokenOf, ulid, type Conn, type Hub, type Line } from '../16/helpers.ts';
import { Confirmer } from '../34/helpers.ts';
import { App, named, raise, t26, t806 } from '../1454/helpers.ts';

export { App };
export const MINUTES = 60_000;
const SUITE = fileURLToPath(new URL('./', import.meta.url));
const BIN = join(tmpdir(), `da1578c-bin-${userInfo().uid}`);
const TICK_MS = 1000 / 60;

const run = (cmd: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<string> => new Promise((resolve, reject) => {
  execFile(cmd, args, { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error) reject(Error(`${cmd} ${args.join(' ')}: ${error.message}; ${stderr.slice(-800)}`));
    else resolve(stdout);
  });
});

let app: Promise<string> | undefined;
export function appWithStandIns(): Promise<string> {
  app ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    await run('cargo', ['build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'test-confirm', '--features', 'test-secrets'], { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' });
    const out = join(BIN, 'deep-app-test-confirm-test-secrets');
    copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-app'), out);
    return out;
  })();
  return app;
}

let pinger: Promise<string> | undefined;
function windowThreadProbe(): Promise<string> {
  pinger ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const out = join(BIN, 'window-thread');
    if (!existsSync(out)) await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), join(SUITE, 'window-thread.swift'), '-o', out]);
    return out;
  })();
  return pinger;
}

export interface Card { handle: string; question: string; pick: string }
export async function askCard(world: CardWorld, question: string): Promise<Card> {
  const asked = await raise(world.live, question);
  return { handle: asked.handle, question, pick: asked.pick.label };
}
export interface CardWorld { home: string; root: string; hub: Hub; head: number; reads: string; confirm: Confirmer; appEnv: Record<string, string>; live: t26.World }

async function seedRecord(root: string, events: number): Promise<void> {
  let now = Date.now() - 86_400_000;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const session = `S${ulid(now)}`;
  const hook = { writer: 'hook', actor: 'you', scope: 'you', session, project: 'shop', agent: 'claude-code' };
  await record.append(hook, { v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: '/work/shop', branch: 'main', thread: session } } as never);
  for (let i = 1; i < events; i += 500) {
    const batch: Promise<unknown>[] = [];
    for (let k = i; k < Math.min(i + 500, events); k++) {
      now += 1;
      batch.push(record.append(hook, { v: 2, id: ulid(now), kind: 'user.ask', ts: now, data: { msg: k, text: `step ${k} of the long session`, tasks: [], from: 'person' } } as never));
    }
    await Promise.all(batch);
  }
  await record.close();
}

export async function cardWorld(events: number): Promise<CardWorld> {
  const home = makeHome();
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  await seedRecord(root, events);
  const reads = join(dirname(home), 'reads.jsonl');
  const confirm = new Confirmer();
  confirm.say(true);
  const hub = await startHub({ home, env: { DEEP_HUB_TEST_READS: reads, DEEP_HUB_TEST_SECRETS: join(dirname(home), 'hub-secrets.json'), DEEP_HUB_TEST_CONFIRM: confirm.path } }, 300_000);
  const conn = await control(root, hub);
  const head = Number((await conn.call('events.read', { after: events - 1, limit: 10 }, 60_000)).result?.log_pos ?? 0);
  conn.close();
  const wt = t26.makeWorktree(join(dirname(home), 'work'));
  const agent = t26.Agent.start(home, wt.path);
  const session = agent.session(wt.path);
  const live: t26.World = { tmp: dirname(home), home, wt, agent, session, hub: { pid: hub.pid, home, socket: hub.socket, child: hub.proc.child, output: () => hub.proc.stderr() } };
  await agent.establish(live.hub, session);
  await t26.initialize(agent);
  const answer = join(dirname(home), 'app-confirm');
  writeFileSync(answer, 'confirmed\n');
  return { home, root, hub, head, reads, confirm, live, appEnv: { DEEP_APP_TEST_SECRETS: join(dirname(home), 'app-secrets.json'), DEEP_APP_TEST_CONFIRM: answer } };
}

const control = (root: string, hub: Hub): Promise<Conn> => openAs(hub.socket, 'cli', tokenOf(root));

export async function cleanup(): Promise<void> {
  await t806.cleanup();
  await cleanup16();
}

export interface Ping { sent: number; answered: number }
export interface WindowThread { answeredPast(at: number): Promise<void>; stop(): Promise<Ping[]> }
export async function watchWindowThread(pid: number): Promise<WindowThread> {
  const child = spawn(await windowThreadProbe(), [String(pid)], { stdio: ['ignore', 'pipe', 'ignore'] });
  own(child.pid);
  const pings: Ping[] = [];
  const waiters = new Set<() => void>();
  let partial = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    const lines = (partial + d).split('\n');
    partial = lines.pop()!;
    for (const line of lines.filter(Boolean)) {
      const [sent, answered] = JSON.parse(line) as number[];
      pings.push({ sent: sent!, answered: answered! });
    }
    for (const wake of [...waiters]) wake();
  });
  const ended = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const answeredPast = (at: number): Promise<void> => Promise.race([ended, new Promise<void>((resolve) => {
    const wake = (): void => { if (pings.some((p) => p.answered >= at)) { waiters.delete(wake); resolve(); } };
    waiters.add(wake);
    wake();
  })]);
  await answeredPast(0);
  return {
    answeredPast,
    stop: async () => {
      child.kill('SIGTERM');
      await ended;
      return pings;
    },
  };
}

async function polled<T>(check: () => Promise<T | undefined> | T | undefined, withinMs: number, pauseMs: number): Promise<T | undefined> {
  const deadline = Date.now() + withinMs;
  for (;;) {
    const got = await check();
    if (got !== undefined || Date.now() > deadline) return got;
    // deadline: a pause between reads of a poll that withinMs bounds; each read looks for the event itself
    await new Promise<void>((resolve) => setTimeout(resolve, pauseMs));
  }
}

export function frameWaits(pings: readonly Ping[], from: number, to: number): number[] {
  const waits: number[] = [];
  for (let t = from; t <= to; t += TICK_MS) {
    const next = pings.find((p) => p.answered >= t);
    waits.push(next ? Math.max(0, next.answered - Math.max(t, next.sent)) : to - t);
  }
  return waits;
}

export const p95 = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)] ?? 0;
};

export function readsFromZero(world: CardWorld, from: number, to: number): number {
  return readFileSync(world.reads, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { at: number; via: string; query: unknown }).filter((r) => {
    if (r.at < from || r.at > to || r.via !== 'read') return false;
    const args = JSON.parse(String(r.query)) as { after?: number }[];
    return args[0]?.after === 0;
  }).length;
}

export async function readsFromZeroOver(world: CardWorld, quietMs: number, withinMs: number): Promise<void> {
  const over = await polled(() => (readsFromZero(world, Date.now() - quietMs, Date.now()) ? undefined : true), withinMs, 500);
  if (!over) throw Error(`BLOCKED: the record was still being read from position 0 ${withinMs} ms after the app's start`);
}

export async function listShows(app: App, question: string, withinMs: number): Promise<boolean> {
  return (await polled(async () => ((await app.tree()).windows.some((w) => JSON.stringify(w.tree).includes(question)) ? true : undefined), withinMs, 500)) ?? false;
}

export function cardShown(app: App, card: Card, withinMs: number): Promise<number | undefined> {
  return polled(async () => (named(await app.tree()).some((n) => n.role === 'AXButton' && n.name.includes(card.pick)) ? Date.now() : undefined), withinMs, 20);
}

export async function answerRecorded(world: CardWorld, card: Card, withinMs: number): Promise<number | undefined> {
  const conn = await control(world.root, world.hub);
  try {
    return await polled(async () => {
      const page = (await conn.call('events.read', { after: world.head, limit: 1000 }, 30_000)).result?.events as Line[] | undefined;
      return page?.some((e) => e.kind === 'ask.answered' && e.subject === card.handle) ? Date.now() : undefined;
    }, withinMs, 50);
  } finally {
    conn.close();
  }
}

export interface Step { name: string; from: number; to: number; done: boolean; waits: number[]; zeroReads: number }
export async function timedStep(app: App, world: CardWorld, name: string, act: () => Promise<unknown>, result: () => Promise<number | undefined>): Promise<Step> {
  const thread = await watchWindowThread(app.pid);
  const from = Date.now();
  await act();
  const shown = await result();
  const to = (shown ?? Date.now()) + 1000;
  await thread.answeredPast(to);
  const pings = await thread.stop();
  return { name, from, to, done: shown !== undefined, waits: frameWaits(pings, from, to), zeroReads: readsFromZero(world, from, to) };
}

export function stepFailures(steps: readonly Step[]): string[] {
  const out: string[] = [];
  for (const s of steps) {
    if (!s.done) out.push(`${s.name}: its result never reached the window or the hub`);
    if (s.zeroReads) out.push(`${s.name}: read the record from position 0 (${s.zeroReads} reads with after 0)`);
    const at = p95(s.waits);
    if (at > 100) out.push(`${s.name}: the window painted within ${Math.round(at)} ms at the 95th percentile, over 100 ms (longest ${Math.round(Math.max(...s.waits))} ms)`);
  }
  return out;
}
