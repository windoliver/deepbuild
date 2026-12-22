import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askSources, openAsks } from '@deepbuild/asks';
import { openRecord, ulid, type EventInput } from '@deepbuild/record';
import { expect, it } from 'vitest';
import { AnswerDelivery } from '../src/answer-delivery.js';
import { AskTasks } from '../src/ask-tasks.js';
import type { Standing } from '../src/claim-types.js';
import { McpOperations } from '../src/mcp-operations.js';
import { SizeScope } from '../src/scope.js';
import type { CallContext, Live } from '../src/session-types.js';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';

const PENDING: Standing = { check: 'price', lane: 'slow', result: 'pending', stale: false, holds: false, inherited: false, covers: [], why: null };
const FAILED: Standing = { ...PENDING, result: 'FAIL', why: '(run): exit 2' };
const TOLD = /price FAIL.*2 at 9 make 11, not 18/s;

async function opened() {
  const dir = mkdtempSync('/tmp/late-failures-');
  const now = () => Date.UTC(2026, 10, 1);
  const core = { writer: 'core', actor: 'you', scope: 'you', session: 'S1', agent: 'claude-code' };
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const raw = record.raw.bind(record);
  const stands = new Map<string, Standing[]>();
  const session = { agent: 'claude-code', cwd: dir } as Live;
  let last: Promise<unknown> = Promise.resolve();
  const queue = <T>(work: () => Promise<T>): Promise<T> => { const run = last.then(work); last = run.catch(() => undefined); return run; };
  const shared = {
    settings: { held: [] }, state: () => ({ live: new Map([['S1', session]]) }), schedule: { queue }, kernel: { stopping: false }, mcp: () => new McpOperations({} as ConstructorParameters<typeof McpOperations>[0]),
    services: {
      record, now, asks, root: { dir }, tasks: new AskTasks({ raw } as ConstructorParameters<typeof AskTasks>[0]), sizing: new SizeScope({ raw } as ConstructorParameters<typeof SizeScope>[0]),
      gate: { standing: (claim: string) => stands.get(claim) ?? [], outputOf: () => '2 at 9 make 11, not 18', verdictOf: () => undefined, writing: () => undefined, written: () => undefined },
    },
    events: { append: async (c: typeof core, e: EventInput) => { await record.append(c, e); }, connection: (_writer: string, extra = {}) => ({ ...core, ...extra }), appendReading: async () => undefined },
  };
  const judging: StopJudging = new StopJudging({ ...shared, delivery: () => delivery } as unknown as StopJudgingOptions);
  const delivery: AnswerDelivery = new AnswerDelivery({ ...shared, judging: () => judging } as unknown as ConstructorParameters<typeof AnswerDelivery>[0]);
  delivery.answers = { waitingFor: async () => [] } as unknown as AnswerDelivery['answers'];
  const woken: string[] = [];
  const settled = () => queue(async () => undefined);
  const lands = async (claim: string, ...checks: Standing[]) => { stands.set(claim, checks); await judging.judged(claim); await settled(); };
  return {
    dir, core, record, asks, judging, delivery, session, woken, settled, lands,
    waits: () => void delivery.waitAnswer({ session: 'S1', cwd: dir, since: 1 }, { role: 'cli' } as CallContext).then((reply) => { if (reply.text) woken.push(String(reply.text)); }),
    async stopped(checks: Standing[] = [PENDING], quickEnded = true) {
      const id = ulid(now());
      await record.append(core, { v: 2, id, kind: 'claim.made', ts: now(), data: { task_ref: 'task:item42', attempt: 1, commit: 'a'.repeat(40), scope: 'session', predictions: [] } });
      const claim = `claim:${id}`;
      stands.set(claim, checks);
      judging.lanes.set(claim, quickEnded ? Promise.resolve({ fast: [], slow: [], snapshot: '', findings: [], readyAt: now() }) : new Promise(() => undefined));
      const lane = await judging.laneOf(claim, 0, true);
      await judging.late.follow('S1', claim, lane?.unjudged);
      return claim;
    },
    question: () => asks.raise({ ...core, writer: 'mcp:S1' }, 'deep_ask.choice', { ...askSources().find((row) => row.source === 'deep_ask.choice')!.fixture.ask as object, deadline: now() + 86_400_000 }),
    asked: async () => (await record.read({ after: 0, kinds: ['ask.created'] })).map((e) => String((e.data as { question: string }).question)),
  };
}
async function idle(body: (w: Awaited<ReturnType<typeof opened>>) => Promise<void>) {
  const w = await opened();
  try { w.waits(); await body(w); } finally { await w.record.close(); rmSync(w.dir, { recursive: true, force: true }); }
}

it('a failure that lands after the stop wakes the session once, with what the check printed', () => idle(async (w) => {
  const claim = await w.stopped();
  await w.lands(claim, FAILED);
  w.waits();
  await w.lands(claim, FAILED);
  expect(w.woken).toEqual([expect.stringMatching(TOLD)]);
  expect(await w.asked()).toEqual([]);
}));

it('a stop whose hold ended before its quick checks did is told what failed by then', () => idle(async (w) => {
  await w.stopped([{ ...FAILED, lane: 'fast' }, { ...PENDING, check: 'parses', lane: 'fast' }], false);
  await w.settled();
  expect(w.woken).toEqual([expect.stringMatching(TOLD)]);
}));

it('a failure the stop itself judged wakes nobody when another check lands', () => idle(async (w) => {
  const judged = { ...FAILED, check: 'parses' };
  await w.lands(await w.stopped([judged, PENDING]), judged, { ...PENDING, result: 'PASS' });
  expect(w.woken).toEqual([]);
}));

it.each<[string, Partial<Standing>]>([
  ['a pass', { result: 'PASS' }],
  ['a check still running', { result: 'pending' }],
  ['a cause outside the code', { result: 'BLOCKED' }],
  ['a failure main shares', { result: 'BLOCKED', holds: true, inherited: true }],
  ['a claim a newer one replaced', { result: 'FAIL', stale: true }],
])('%s wakes nobody and is told at no prompt', (_, over) => idle(async (w) => {
  await w.lands(await w.stopped(), { ...PENDING, ...over });
  expect(w.woken).toEqual([]);
  expect(w.judging.late.atPrompt('S1')).toBeUndefined();
}));

it('an open question holds the wake, and the next prompt tells the failure once', () => idle(async (w) => {
  const claim = await w.stopped();
  await w.question();
  await w.lands(claim, FAILED);
  expect(w.woken).toEqual([]);
  expect(w.judging.late.atPrompt('S1')).toMatch(TOLD);
  expect(w.judging.late.atPrompt('S1')).toBeUndefined();
}));

it('a session stopped on a sign-in is not woken, and the prompt that resumes it tells the failure', () => idle(async (w) => {
  const claim = await w.stopped();
  w.delivery.routesOf('S1').blocked = 'sign_in_required';
  await w.lands(claim, FAILED);
  expect(w.woken).toEqual([]);
  expect(w.judging.late.atPrompt('S1')).toMatch(TOLD);
}));

it('an ask that ends at the pull request wakes nobody once it is open', () => idle(async (w) => {
  const claim = await w.stopped(), id = ulid(Date.UTC(2026, 10, 1));
  await w.record.append({ ...w.core, writer: 'hook' }, { v: 1, id, kind: 'user.ask', ts: Date.UTC(2026, 10, 1), data: { msg: 1, text: 'Open the pull request, then stop.', tasks: [], from: 'person' } });
  Object.assign(w.session, { prOpened: 'https://example.test/pull/7', turnAsk: id, claim });
  await w.lands(claim, FAILED);
  expect(w.woken).toEqual([]);
}));

it('deep off wakes nobody, and the next prompt still tells the failure', () => idle(async (w) => {
  writeFileSync(join(w.dir, 'gates.json'), '{"off":true}');
  await w.lands(await w.stopped(), FAILED);
  expect(w.woken).toEqual([]);
  expect(w.judging.late.atPrompt('S1')).toMatch(TOLD);
}));

it('failing alike twice with nothing newly passing asks the person once and wakes nobody again', () => idle(async (w) => {
  await w.lands(await w.stopped(), FAILED);
  w.waits();
  await w.lands(await w.stopped(), FAILED);
  expect(w.woken).toHaveLength(1);
  expect(await w.asked()).toEqual([expect.stringMatching(/stalled: two stops with the same open items/)]);
}));

it('a claim that turns green between two alike failures starts the count again', () => idle(async (w) => {
  await w.lands(await w.stopped(), FAILED);
  w.waits();
  await w.lands(await w.stopped(), { ...PENDING, result: 'PASS' });
  await w.lands(await w.stopped(), FAILED);
  expect(w.woken).toHaveLength(2);
  expect(await w.asked()).toEqual([]);
}));
