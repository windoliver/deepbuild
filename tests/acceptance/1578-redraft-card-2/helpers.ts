import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { cleanup as cleanup16, makeHome, openAs, startHub, tokenOf, ulid, type Hub, type Line } from '../16/helpers.ts';
import { Confirmer } from '../34/helpers.ts';
import { App, t806 } from '../1454/helpers.ts';
import { appEnv, appWith, setupFinished } from '../1606/helpers.ts';

export { App };

export const TAG = '#1578.1873d0ea';
export const BUDGET_MS = 100;
export const WATCH_MS = 1000;
const SUITE = fileURLToPath(new URL('./', import.meta.url));
const BIN = join(tmpdir(), `da1578c2-bin-${userInfo().uid}`);
const SESSION = 'dh1578c2-long-session';
const PROJECT = 'dh1578c2-project';

export interface Card { handle: string; question: string; option: string }
export interface World { home: string; root: string; hub: Hub; reads: string; head: number; cards: Card[] }

const run = (file: string, args: string[]): Promise<string> =>
  new Promise((resolve, reject) => execFile(file, args, { maxBuffer: 64 * 1024 * 1024, timeout: 600_000 }, (error, stdout, stderr) => (error ? reject(Error(`${file} ${args.join(' ')}: ${error.message} ${stderr}`)) : resolve(stdout))));

let compiled: Promise<string> | undefined;
export function stepBinary(): Promise<string> {
  compiled ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const source = join(SUITE, 'step.swift');
    const out = join(BIN, `step-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (!existsSync(out)) await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out]);
    return out;
  })();
  return compiled;
}

async function seedRecord(root: string, events: number, cards: number): Promise<Card[]> {
  const now = () => Date.now();
  const record = await openRecord({ path: join(root, "ledger.db"), now, batched: { busy: () => true } });
  const hook = { writer: 'hook', actor: 'you', scope: 'you', session: SESSION, project: PROJECT, agent: 'claude-code' };
  await record.append(hook, { v: 1, id: ulid(), kind: 'session.start', ts: now(), data: { agent: 'claude-code', worktree: '/tmp/dh1578c2-work', branch: 'main', thread: SESSION } });
  const pending: Promise<unknown>[] = [];
  for (let i = 1; i < events; i++) {
    pending.push(record.append(hook, { v: 3, id: ulid(), kind: 'tool.before', ts: now(), data: { kind: 'read', paths: [`/tmp/dh1578c2-work/file-${i % 97}.ts`], command: null, call: `toolu_dh1578c2_${i}` } }));
    if (pending.length >= 2000) await Promise.all(pending.splice(0));
    if (i % 50_000 === 0) stage(`seeded ${i} events`);
  }
  await Promise.all(pending);
  stage(`seeded ${events} events`);
  const core = await openAsks({ record, now, deliver: () => undefined });
  const row = askSources().find((r) => r.source === 'deep_ask.choice');
  if (!row) throw Error('BLOCKED: setup: ask.sources@1 has no row deep_ask.choice');
  const fixture = row.fixture.ask as Line;
  const out: Card[] = [];
  for (let i = 0; i < cards; i++) {
    const question = `Which header colour for page ${i + 1} of the shop?`;
    const ask: Line = { ...fixture, question, key: createHash('sha256').update(`#1578 ${question}`).digest('hex'), deadline: now() + 86_400_000, pinned_to: { ...(fixture.pinned_to as Line), ref: createHash('sha256').update(question).digest('hex') } };
    const handle = await core.raise({ writer: 'core', actor: 'you', scope: 'you' }, 'deep_ask.choice', ask);
    out.push({ handle, question, option: (ask.options as { label: string }[])[0]!.label });
  }
  await record.close();
  return out;
}

export async function cardWorld(events: number, cards: number): Promise<World> {
  const home = makeHome();
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  setupFinished(root);
  const seeded = await seedRecord(root, events, cards);
  const reads = join(dirname(home), 'hub-reads.jsonl');
  const confirm = new Confirmer();
  confirm.say(true);
  const hub = await startHub({ home, env: { DEEP_HUB_TEST_SECRETS: join(dirname(home), 'hub-secrets.json'), DEEP_HUB_TEST_CONFIRM: confirm.path, DEEP_HUB_TEST_READS: reads } }, 600_000);
  stage("hub up");
  return { home, root, hub, reads, head: events, cards: seeded };
}

export async function launchApp(w: World): Promise<App> {
  const { binary } = await appWith();
  return App.launch({ home: w.home, binary, env: appEnv(w, 'confirmed') });
}

export interface Step { found: boolean; pressed?: boolean; code?: number; at?: number; pressMs?: number; longestMs?: number; shownMs?: number; endedAt?: number }
export async function pressAndWatch(app: App, text: string, role: string | undefined, shown: { text: string; role: string } | undefined): Promise<Step> {
  const out = await run(await stepBinary(), ['press', String(app.pid), text, role ?? '-', shown?.text ?? '-', shown?.role ?? '-', String(WATCH_MS)]);
  return JSON.parse(out.trim().split('\n').at(-1)!) as Step;
}

export function readsFromZero(file: string, from: number, to: number): string[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { at: number; via: string; query: unknown }).filter((r) => {
    if (r.at < from || r.at > to || typeof r.query !== "string") return false;
    if (r.via === "read") return (JSON.parse(r.query) as { after?: number }[])[0]?.after === 0;
    const bound = /FROM events WHERE log_pos > \?[\s\S]* -- (\[.*\])$/.exec(r.query);
    return r.via === "raw" && bound !== null && (JSON.parse(bound[1]!) as unknown[])[0] === 0;
  }).map((r) => `${r.via} ${String(r.query)}`);
}

export async function answerOf(w: World, card: Card, ms: number): Promise<Line | undefined> {
  const conn = await openAs(w.hub.socket, 'cli', tokenOf(w.root));
  try {
    const end = Date.now() + ms;
    for (;;) {
      const page = (await conn.call('events.read', { after: w.head - 1, kinds: ['ask.answered'], limit: 1000 }, 30_000)).result?.events as Line[] | undefined;
      const found = page?.find((e) => e.subject === card.handle);
      if (found || Date.now() > end) return found;
      await tick(250);
    }
  } finally {
    conn.close();
  }
}

export async function rowShown(app: App, card: Card, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    const tree = await app.tree();
    if (JSON.stringify(tree.windows).includes(card.question)) return true;
    if (Date.now() > end) return false;
    await tick(500);
  }
}

export const tick = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms)); // deadline: a poll interval inside a wait bounded by its own end time

export const stage = (what: string): void => { process.stdout.write(`${new Date().toISOString()} ${what}\n`); };

export const p95 = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1] ?? Infinity;

export async function cleanup(): Promise<void> {
  await cleanup16();
  await t806.cleanup();
}
