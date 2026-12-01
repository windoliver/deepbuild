import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { openAsks, type Asks, type WindowReadings } from '../src/index.js';

type Obj = { [key: string]: JsonValue };
const T0 = Date.UTC(2026, 10, 29, 12, 0, 0);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const RESETS = T0 + 2 * HOUR;
const who = { actor: 'you', scope: 'you' };
const SESSION = '7d1532aa-0b1c-4d2e-8f3a-4b5c6d7e8f90';
const SUBJECT = `session:${SESSION.replace(/[^0-9A-Za-z]/g, '')}`;
const BLOCK = 'sig:1532a0b1c2d3e4f5';
const hook: Connection = { writer: 'hook', ...who, session: SESSION, agent: 'claude-code' };
const USAGE: Obj = { covers: 'turn', model: 'claude-haiku-5-5', input: { value: 2156, exact: true }, cached: { value: 0, exact: true }, output: { value: 118, exact: true }, context_fill: 0.08, cost: { usd: 0.01, basis: 'reported' } };
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

let serial = 0;
const ulid = (ms: number): string => {
  let time = '';
  for (let left = ms, digit = 0; digit < 10; digit++, left = Math.floor(left / 32)) time = CROCKFORD[left % 32] + time;
  let tail = '';
  for (let left = ++serial, digit = 0; digit < 16; digit++, left = Math.floor(left / 32)) tail = CROCKFORD[left % 32] + tail;
  return time + tail;
};
const seq = (ms: number): string => String(BigInt(ms) * 1_000_000n + BigInt(++serial));

let dir: string;
let now: number;
let record: RecordStore;
let asks: Asks;
let readingsHeld: WindowReadings | undefined;
let shareHeld = 95;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-asks-window-room-'));
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: {
    deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
    default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
    fallback: ['change-owner'], fold: 5,
  } }));
  now = T0;
  readingsHeld = undefined;
  shareHeld = 95;
  record = await openRecord({ path: join(dir, 'record.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, deliver: () => undefined, home: dir, windows: { read: (signature) => (signature === BLOCK && readingsHeld ? { readings: readingsHeld, share: shareHeld } : undefined) } });
  await record.append(hook, { v: 1, id: ulid(now), kind: 'session.start', ts: now, seq: seq(now), data: { agent: 'claude-code', worktree: join(dir, 'w'), branch: 'main', thread: SESSION } });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

async function spentWindowTaskOpens(): Promise<string> {
  now += MINUTE;
  await record.append(hook, { v: 4, id: ulid(now), kind: 'agent.stop', subject: SUBJECT, ts: now, seq: seq(now), data: { turn: 1, did_work: false, claim: false, cause: 'plan_window_spent', usage: USAGE, outcome: 'failed', signature: BLOCK, owner: 'service', plan_resets: RESETS } });
  now += 5_000;
  await asks.tick();
  const task = (await asks.inbox()).find((row) => row.kind === 'unblock');
  expect(task?.outcome, 'the spent window raises its task').toBe('unanswered');
  return task!.ask;
}
async function outcomeAMinuteOn(task: string, held: WindowReadings | undefined): Promise<string | undefined> {
  now += MINUTE;
  readingsHeld = held;
  await asks.tick();
  return (await asks.inbox()).find((row) => row.ask === task)?.outcome;
}

it('a spent window task waits for its reset while no reading newer than it shows room: none held, as after a hub restart, one from before the task, and a newer one still past the share', async () => {
  const task = await spentWindowTaskOpens();
  expect(await outcomeAMinuteOn(task, undefined), 'no reading held').toBe('unanswered');
  expect(await outcomeAMinuteOn(task, [['five_hour', { used: 30, resets: RESETS + 5 * HOUR, at: T0 }]]), 'a reading from before the task').toBe('unanswered');
  expect(await outcomeAMinuteOn(task, [['five_hour', { used: 100, resets: RESETS, at: now + MINUTE }]]), 'a newer reading still past the share').toBe('unanswered');
});

it('a reading newer than the task that shows room closes it before its reset, at the time the hub read it', async () => {
  const task = await spentWindowTaskOpens();
  const arrives = now + MINUTE;
  expect(await outcomeAMinuteOn(task, [['five_hour', { used: 30, resets: RESETS + 5 * HOUR, at: arrives }]])).toBe('moot');
  const moot = (await record.read({ after: 0, limit: 1000 })).find((event) => event.kind === 'ask.moot' && event.subject === task);
  expect(moot?.data).toEqual({ because: 'window_reset', at: arrives });
});

it('a newer reading has room only under the share the task is held to: 92% used waits under a 90% share and closes the task under 95%', async () => {
  const task = await spentWindowTaskOpens();
  shareHeld = 90;
  expect(await outcomeAMinuteOn(task, [['five_hour', { used: 92, resets: RESETS, at: now + MINUTE }]]), 'under a 90% share').toBe('unanswered');
  shareHeld = 95;
  expect(await outcomeAMinuteOn(task, [['five_hour', { used: 92, resets: RESETS, at: now + MINUTE }]]), 'under a 95% share').toBe('moot');
});
