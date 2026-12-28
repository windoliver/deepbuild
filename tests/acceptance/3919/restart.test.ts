import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection, RecordStore } from '../../../packages/record/src/index.ts';
import { AskRefused, openAsks } from '../../../packages/asks/src/index.ts';
import type { Asks, ResolverAnswer, ResolverAsk } from '../../../packages/asks/src/index.ts';
import { resolverDecisions } from '../../../packages/resolver-decisions/src/index.ts';

const TAG = '#3919.f30021ec';
const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);
const SESSION = 'S3919';
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const who = { actor: 'you', scope: 'you' };
const hook: Connection = { writer: 'hook', ...who, session: SESSION };
const agent: Connection = { writer: `mcp:${SESSION}`, ...who, session: SESSION };
const card: Connection = { writer: 'app', ...who };
const question = () => ({
  kind: 'taste', may_answer: 'verified_channel', question: 'Which header?',
  options: [{ id: 'blue', label: 'Blue', decision: 'none' }, { id: 'green', label: 'Green', decision: 'none' }],
  recommended: 'blue', deadline: T0 + 72 * 3_600_000, fallback: 'you', default: 'blue', provisional: false, owner: 'you',
  key: sha('taste:header'), pinned_to: { kind: 'evidence', ref: sha('header') },
});

interface Reading { at: string; status: string; needsYou: boolean }
interface Restarted {
  ask: string;
  asks: Asks;
  record: RecordStore;
  whileUp: string;
  readings: Reading[];
}

const made: string[] = [];
const opened: RecordStore[] = [];
afterEach(async () => {
  for (const record of opened.splice(0)) await record.close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function restarted(): Promise<Restarted> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-3919-'));
  made.push(dir);
  const path = join(dir, 'record.db');
  let now = T0;
  const clock = (): number => now;
  const read = async (asks: Asks, ask: string, at: string): Promise<Reading> => {
    const row = (await asks.inbox()).find((r) => r.ask === ask);
    return { at, status: row?.status ?? 'missing', needsYou: (await asks.needsYou()).some((c) => c.ask === ask) };
  };

  const record = await openRecord({ path, now: clock });
  opened.push(record);
  const asks = await openAsks({ record, now: clock, deliver: () => undefined });
  const real = resolverDecisions({ record });
  let stopping = false;
  let asked: (ask: string) => void = () => undefined;
  const consulted = new Promise<string>((resolve) => { asked = resolve; });
  asks.registerResolver('resolver-decisions', async (ask: ResolverAsk): Promise<ResolverAnswer | undefined> => {
    if (!stopping) return real(ask);
    asked(ask.ask);
    return new Promise<ResolverAnswer | undefined>(() => undefined);
  });

  await record.append(hook, { v: 1, id: ulid(now += 1), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: join(dir, 'none'), branch: 'main', thread: SESSION } });
  now += 1000;
  const first = await asks.raise(agent, 'deep_ask.taste', question());
  now += 1000;
  await asks.answer(card, first, { option: 'green' });
  now += 1000;
  const again = await asks.raise(agent, 'deep_ask.taste', question());
  const whileUp = (await asks.inbox()).find((r) => r.ask === again)?.outcome ?? 'missing';

  now += 1000;
  stopping = true;
  const raising = asks.raise(agent, 'deep_ask.taste', question());
  raising.catch(() => undefined);
  const ask = await Promise.race([consulted, raising]);
  now += 1000;
  await asks.tick();
  const readings = [await read(asks, ask, 'before the stop')];
  await record.close();

  now += 5000;
  const recordAfter = await openRecord({ path, now: clock });
  opened.push(recordAfter);
  const asksAfter = await openAsks({ record: recordAfter, now: clock, deliver: () => undefined });
  readings.push(await read(asksAfter, ask, 'the core opened'));
  asksAfter.registerResolver('resolver-decisions', resolverDecisions({ record: recordAfter }));
  for (const tick of [1, 2, 3]) {
    now += 1000;
    await asksAfter.tick();
    readings.push(await read(asksAfter, ask, `tick ${tick}`));
  }
  return { ask, asks: asksAfter, record: recordAfter, whileUp, readings };
}

const events = async (record: RecordStore, kind: string) => (await record.read({ after: 0, limit: 10_000 })).filter((e) => e.kind === kind);

it(`${TAG} the ask closes as decided_for_you on restart`, async () => {
  const { ask, asks, record, whileUp } = await restarted();
  expect(whileUp, 'the same question asked again while the hub stayed up').toBe('decided_for_you');
  const row = (await asks.inbox()).find((r) => r.ask === ask);
  const recorded = (await record.table('asks')).rows.find((r) => r.id === ask.slice(4))?.outcome;
  expect({ inbox: row?.outcome, status: row?.status, record: recorded }, `${ask}, raised before the stop, after the restart and three ticks`)
    .toEqual({ inbox: 'decided_for_you', status: 'closed', record: 'decided_for_you' });
}, 120_000);

it(`${TAG} the ask never reaches shown`, async () => {
  const { ask, record, readings } = await restarted();
  const batched = (await events(record, 'ask.batched')).filter((e) => JSON.stringify(e.data).includes(ask)).length;
  expect({ shown: readings.filter((r) => r.status === 'shown').map((r) => r.at), needsYou: readings.filter((r) => r.needsYou).map((r) => r.at), batched }, `${ask}: where its inbox row read shown, where Needs you held it, and the record's ask.batched events naming it`)
    .toEqual({ shown: [], needsYou: [], batched: 0 });
}, 120_000);

it(`${TAG} the ask accepts no second answer`, async () => {
  const { ask, asks, record } = await restarted();
  const second = await asks.answer(card, ask, { option: 'blue' }).then(() => 'accepted', (error: unknown) => (error instanceof AskRefused ? 'refused' : Promise.reject(error)));
  const answered = (await events(record, 'ask.answered')).filter((e) => e.subject === ask).length;
  expect({ second, answered }, `your answer blue to ${ask} after the restart, and the record's ask.answered events for it`).toEqual({ second: 'refused', answered: 0 });
}, 120_000);
