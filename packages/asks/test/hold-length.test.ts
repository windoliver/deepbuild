import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { askSources, draftAskSettings, openAsks, type Asks, type Delivery } from '../src/index.js';

type Obj = { [key: string]: JsonValue };
const T0 = Date.UTC(2026, 11, 2, 12, 0, 0);
const SECOND = 1000;
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const you = { actor: 'you', scope: 'you' };
const core = (session: string): Connection => ({ writer: 'core', ...you, session });
const app: Connection = { writer: 'app', ...you };

let n = 0;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const id = (ms: number): string => {
  let time = '';
  for (let t = ms, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time;
  let tail = '';
  for (let k = ++n, i = 0; i < 16; i++, k = Math.floor(k / 32)) tail = CROCKFORD[k % 32] + tail;
  return time + tail;
};

let dir: string;
let home: string;
let repo: string;
let now: number;
let record: RecordStore;
let asks: Asks;
let delivered: { ask: string; at: number }[];

const writeHold = (hold: string | undefined): void => {
  const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')) as Obj;
  const kept = { ...(config.asks as Obj) };
  if (hold === undefined) delete kept.hold;
  else kept.hold = hold;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ ...config, asks: kept }));
};

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-asks-hold-'));
  home = join(dir, 'home');
  repo = join(dir, 'repo');
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  now = T0;
  delivered = [];
  await draftAskSettings(home);
  record = await openRecord({ path: join(dir, 'record.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, home, deliver: (d: Delivery) => { delivered.push({ ask: d.ask, at: now }); } });
});
afterEach(async () => {
  await record.close().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
});

async function approvedPush(subject: string): Promise<{ ask: string; until: number; at: number }> {
  await record.append({ writer: 'hook', ...you, session: subject }, { v: 1, id: id(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: repo, branch: 'main', thread: subject } });
  const source = askSources().find((r) => r.kind === 'authority')!.source;
  const ask = await asks.raise(core(subject), source, {
    kind: 'authority', may_answer: 'trusted_path', question: `Push ${subject}?`, options: [{ id: 'push', label: 'Push', decision: 'allow' }, { id: 'keep', label: 'Keep', decision: 'deny' }],
    recommended: null, deadline: now + 86_400_000, fallback: 'you', default: 'keep', provisional: false, owner: 'you', key: sha(subject), pinned_to: { kind: 'evidence', ref: sha(subject) },
  }, { steps: [{ does: `git push origin ${subject}`, changes: ['origin'], undo: "can't undo", public: true, cost: 0 }], diff: sha(subject) });
  const card = await asks.card(ask);
  const at = now;
  await asks.answer(app, ask, { option: 'push', plan_hash: card.plan!.hash, token: `click-${subject}` });
  const held = (await record.read({ after: 0, limit: 10_000 })).filter((e) => e.kind === 'approval.held' && e.subject === ask).at(-1);
  return { ask, until: (held!.data as Obj).until as number, at };
}

const startedAt = async (ask: string): Promise<number | undefined> =>
  (await record.read({ after: 0, limit: 10_000 })).find((e) => e.kind === 'approval.started' && e.subject === ask)?.ts;

describe('the hold before a step that can\'t be undone is yours to set (#3252)', () => {
  it('holds an approved push for the 30 s your settings name, and starts it at 30 s, not at 10 s', async () => {
    writeHold('30s');
    const push = await approvedPush('main');
    expect(push.until - push.at).toBe(30 * SECOND);
    now = push.at + 10 * SECOND;
    await asks.tick();
    expect(await asks.stepHeld(push.ask)).toBe(true);
    expect(await startedAt(push.ask)).toBeUndefined();
    now = push.at + 30 * SECOND;
    expect(await asks.stepHeld(push.ask)).toBe(false);
    expect(await startedAt(push.ask)).toBe(push.at + 30 * SECOND);
  });

  it('holds 10 s when your settings name no hold, as an install from before this does', async () => {
    writeHold(undefined);
    const push = await approvedPush('main');
    expect(push.until - push.at).toBe(10 * SECOND);
  });

  it('draws the hold at setup at 10 s beside the deadlines', () => {
    const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')) as { asks: Obj };
    expect(config.asks.hold).toBe('10s');
    expect(config.asks.deadline).toBeDefined();
  });

  it('ignores a hold the repo\'s done.yaml names: the hold is your value', async () => {
    writeHold('30s');
    writeFileSync(join(repo, '.deepbuild', 'done.yaml'), 'asks:\n  hold: 3s\n');
    const push = await approvedPush('main');
    expect(push.until - push.at).toBe(30 * SECOND);
  });

  it('never holds less than 10 s or more than 120 s, whatever the file holds', async () => {
    writeHold('5s');
    const short = await approvedPush('short');
    expect(short.until - short.at).toBe(10 * SECOND);
    writeHold('300s');
    const long = await approvedPush('long');
    expect(long.until - long.at).toBe(120 * SECOND);
  });

  it('keeps the length a hold started with: changed from 10 s to 60 s at 4 s in, that push starts at 10 s and the next holds 60 s', async () => {
    writeHold('10s');
    const first = await approvedPush('first');
    now = first.at + 4 * SECOND;
    writeHold('60s');
    await asks.tick();
    const next = await approvedPush('next');
    now = first.at + 10 * SECOND;
    expect(await asks.stepHeld(first.ask)).toBe(false);
    expect(await startedAt(first.ask)).toBe(first.at + 10 * SECOND);
    expect(next.until - next.at).toBe(60 * SECOND);
  });
});
