import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { openAsks, type Asks, type PlanInput } from '../src/index.js';

const T0 = Date.UTC(2026, 11, 22, 12, 0, 0);
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const cli: Connection = { writer: 'cli', actor: 'you', scope: 'you' };
const sources = JSON.parse(readFileSync(new URL('../sources.json', import.meta.url), 'utf8')) as { source: string; fixture: { ask: Record<string, JsonValue> } }[];
const { fixture } = sources.find((s) => s.source === 'work.proposals')!;
const plan: PlanInput = { steps: [1, 2, 3].map((n) => ({ does: `row ${n}`, changes: [`.deepbuild/goal/${n}.test.mjs`], undo: 'close the task it filed', public: true, cost: 0 })), diff: sha256Hex(canonicalize('three rows')) };
const hash = sha256Hex(canonicalize({ steps: plan.steps, diff: plan.diff } as unknown as JsonValue));
let dir: string;
let record: RecordStore;
let asks: Asks;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'asks-rows-'));
  record = await openRecord({ path: join(dir, 'record.db'), now: () => T0 });
  asks = await openAsks({ record, now: () => T0, deliver: () => undefined });
});
afterAll(async () => { await record.close(); rmSync(dir, { recursive: true, force: true }); });
const raise = (n: number): Promise<string> => asks.raise(core, 'work.proposals', { ...fixture.ask, deadline: T0 + 86_400_000, key: sha256Hex(canonicalize(`run ${n}`)) }, plan);
const answered = async (ask: string): Promise<unknown> => (await record.read({ after: 0, limit: 1000 })).filter((e) => e.kind === 'ask.answered' && e.subject === ask).map((e) => [e.v, (e.data as { steps?: number[] }).steps]);

it('an answer for some rows records which, one for every row records none, and a row the ask has not is refused', async () => {
  const some = await raise(1);
  for (const rows of [[], [0], [4], ['1'], 1]) await expect(asks.answer(cli, some, { option: 'keep', rows }), JSON.stringify(rows)).rejects.toThrow(/has 3 rows/);
  await expect(asks.answer(cli, some, { words: 'the first', rows: [1] })).rejects.toThrow(/rows go with the option/);
  await asks.answer(cli, some, { option: 'keep', rows: [3, 1, 3] });
  expect(await answered(some)).toEqual([[8, [0, 2]]]);
  const every = await raise(2);
  await asks.answer(cli, every, { option: 'keep', rows: [1, 2, 3] });
  expect(await answered(every)).toEqual([[6, undefined]]);
});

it('a yes for some rows approves those alone', async () => {
  const ask = await raise(3);
  await asks.answer(cli, ask, { option: 'allow', plan_hash: hash, token: 'click-1', rows: [2] });
  expect(await answered(ask)).toEqual([[8, [1]]]);
  expect(await Promise.all(plan.steps.map(async (step) => (await asks.beforeStep(ask, step)).run))).toEqual([false, true, false]);
});
