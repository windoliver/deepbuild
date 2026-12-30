import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askSources, openAsks } from '@deepbuild/asks';
import { openRecord, ulid, type EventInput } from '@deepbuild/record';
import { expect, it, vi } from 'vitest';
import { AnswerDelivery } from '../src/answer-delivery.js';
import { AskTasks } from '../src/ask-tasks.js';
import type { Standing } from '../src/claim-types.js';
import { wakeable } from '../src/hub-shared.js';
import { McpOperations } from '../src/mcp-operations.js';
import { SizeScope } from '../src/scope.js';
import { SessionState } from '../src/session-state.js';
import type { CallContext, Live } from '../src/session-types.js';
import type { HookMeta } from '../src/wire.js';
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
  let setupFails: (why: Error) => void = () => undefined;
  const kinds = new Promise<never>((_, fails) => { setupFails = fails; });
  const queue = <T>(work: () => Promise<T>): Promise<T> => { const run = last.then(work); last = run.catch(() => undefined); return run; };
  const shared = {
    settings: { held: [] }, state: () => ({ live: new Map([['S1', session]]), sessions: new Map(), sessionHosts: new Map() }), control: () => ({ briefAnswered: () => false }), memory: () => ({ permissionsAnswered: () => false }), schedule: { queue, wakeable, abandoned: new Set(), askingSoon: () => undefined }, kernel: { stopping: false }, mcp: () => new McpOperations({} as ConstructorParameters<typeof McpOperations>[0]),
    services: {
      record, now, asks, root: { dir }, hosts: { answered: () => false }, agents: { delivered: () => false }, box: { delivered: () => false }, tasks: new AskTasks({ raw } as ConstructorParameters<typeof AskTasks>[0]), sizing: new SizeScope({ raw } as ConstructorParameters<typeof SizeScope>[0]),
      checkKinds: () => kinds, openItems: { stillNeeded: async () => undefined }, holds: { planted: () => undefined, offers: new Set() }, questions: { atStop: async () => undefined, ruledBack: async () => [] },
      gate: { turnEnded: async () => undefined, keptWorking: () => undefined, held: async () => undefined, standing: (claim: string) => stands.get(claim) ?? [], outputOf: () => '2 at 9 make 11, not 18', verdictOf: () => undefined, writing: () => undefined, written: () => undefined },
    },
    events: { append: async (c: typeof core, e: EventInput) => { await record.append(c, e); }, connection: (_writer: string, extra = {}) => ({ ...core, ...extra }), appendReading: async () => undefined },
  };
  const judging: StopJudging = new StopJudging({ ...shared, delivery: () => delivery } as unknown as StopJudgingOptions);
  const delivery: AnswerDelivery = new AnswerDelivery({ ...shared, judging: () => judging } as unknown as ConstructorParameters<typeof AnswerDelivery>[0]);
  delivery.answers = { waitingFor: async () => [], waitsOnTask: async () => undefined } as unknown as AnswerDelivery['answers'];
  const woken: string[] = [];
  const settled = () => queue(async () => undefined);
  const lands = async (claim: string, ...checks: Standing[]) => { stands.set(claim, checks); await judging.judged(claim); await settled(); };
  return {
    dir, core, record, asks, judging, delivery, session, stands, woken, settled, lands, setupFails: () => setupFails(Error('no checkout')),
    waits: () => void delivery.waitAnswer({ session: 'S1', cwd: dir, since: Date.now() }, { role: 'cli' } as CallContext).then((reply) => { if (reply.text) woken.push(String(reply.text)); }),
    async stopped(checks: Standing[] = [PENDING], quickEnded = true, task = 'task:item42') {
      const id = ulid(now());
      await record.append(core, { v: 2, id, kind: 'claim.made', ts: now(), data: { task_ref: task, attempt: 1, commit: 'a'.repeat(40), scope: 'session', predictions: [] } });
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

it('a session handed a late failure is still at work until its ten seconds to wake are over', () => idle(async (w) => {
  let at = Date.UTC(2026, 10, 1);
  const state = new SessionState({ services: { now: () => at, gate: { atWork: () => false } }, delivery: () => w.delivery } as unknown as ConstructorParameters<typeof SessionState>[0]);
  const goesOn = () => state.goesOn('S1', { id: 'the stop', ts: at, looping: false });
  w.waits();
  expect(goesOn(), 'a newer waiter took the first one\'s place').toBe(false);
  await w.lands(await w.stopped(), FAILED);
  expect(w.woken).toEqual([expect.stringMatching(TOLD)]);
  expect(goesOn(), 'its next turn has not begun').toBe(true);
  at += 10_000;
  expect(goesOn(), 'nothing woke it').toBe(false);
}));

it('a session whose claim is still being set up is still at work until its setup ends', () => idle(async (w) => {
  const state = new SessionState({ services: { now: Date.now, gate: { atWork: () => false } }, delivery: () => w.delivery, judging: () => w.judging } as unknown as ConstructorParameters<typeof SessionState>[0]);
  const claim = await w.stopped();
  state.live.set('S1', { ...w.session, claim });
  const goesOn = () => state.goesOn('S1', { id: 'the stop', ts: Date.now(), looping: false });
  expect(goesOn(), 'its checks have ended').toBe(false);
  await w.judging.runClaim({ claim, session: 'S1', task: 'task:item42', commit: 'a'.repeat(40), base: 'b'.repeat(40), cwd: w.dir, deliverables: [], requirements: [], checks: [], definition: 'none', joins: true });
  expect(goesOn(), 'its checks are not placed yet').toBe(true);
  w.setupFails();
  await vi.waitFor(() => expect(goesOn(), 'they never started').toBe(false));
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

it('a question nobody answered in time wakes the agent that waits on it with the default', () => idle(async (w) => {
  const ask = await w.asks.raise({ ...w.core, writer: 'mcp:S1' }, 'deep_ask.choice', {
    ...askSources().find((row) => row.source === 'deep_ask.choice')!.fixture.ask as object, question: 'Euros or dollars on the receipt?',
    options: [{ id: 'eur', label: 'Euros', decision: 'none' }, { id: 'usd', label: 'Dollars', decision: 'none' }], recommended: null, default: 'eur', provisional: false, deadline: Date.UTC(2026, 10, 3),
  });
  await w.record.append(w.core, { v: 1, id: ulid(Date.UTC(2026, 10, 1)), kind: 'ask.defaulted', subject: ask, ts: Date.UTC(2026, 10, 1), data: { answer: 'eur', plan_hash: null, decision: 'none' } });
  w.delivery.answered({ ask, session: 'S1', option: 'eur', decision: 'none', words: null, image: null, provisional: false, undoes: null, because: null, budget: null });
  await vi.waitFor(() => expect(w.woken).toEqual([expect.stringMatching(/nobody answered "Euros or dollars on the receipt\?" in time.*Euros\. Go on/)]));
}));

it('a question that is not about this work holds no failure back', () => idle(async (w) => {
  await w.asks.raise(w.core, 'issue.twice', { ...askSources().find((row) => row.source === 'issue.twice')!.fixture.ask as object, deadline: Date.UTC(2026, 10, 3) });
  await w.lands(await w.stopped(), FAILED);
  expect(w.woken).toEqual([expect.stringMatching(TOLD)]);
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

it('a slow check two requests share wakes the session once when it fails after the stop, and counts a round for one of them', () => idle(async (w) => {
  const [first, second] = [await w.stopped([PENDING], true, 'task:first'), await w.stopped([PENDING], true, 'task:second')];
  w.stands.set(second, [FAILED]);
  await w.lands(first, FAILED);
  w.waits();
  await w.lands(second, FAILED);
  expect(w.woken).toEqual([expect.stringMatching(TOLD)]);
  expect(w.woken[0]!.split('sent this claim back')).toHaveLength(2);
  const counted = (await w.record.read({ after: 0, kinds: ['claim.progress'] })).map((e) => (e.data as { task: string }).task);
  expect(counted).toEqual(['task:second']);
}));

const PARSES: Standing = { ...PENDING, check: 'parses', lane: 'fast', result: 'FAIL', why: '(run): exit 1' };
const TOTALS: Standing = { ...PARSES, check: 'totals' };

async function stops(w: Awaited<ReturnType<typeof opened>>, ...requests: Standing[][]): Promise<{ claims: string[]; sentBack: string[] }> {
  Object.assign(w.session, { calls: new Map(), background: new Map(), wakeups: [], crons: new Map() });
  const claims: string[] = [];
  for (const [i, checks] of requests.entries()) claims.push(await w.stopped(checks, true, `task:${i}`));
  Object.assign(w.session, { judged: true, claiming: Promise.resolve(claims) });
  const meta = { id: ulid(Date.UTC(2026, 10, 1)), session: 'S1', agent: 'claude-code', cwd: w.dir, fields: { last_assistant_message: 'Done.' } };
  const { block } = await w.judging.stopReply(meta as unknown as HookMeta, Date.now() + 60_000, w.delivery.routesOf('S1', w.dir), () => 0);
  return { claims, sentBack: [...(block ?? '').matchAll(/check (\w+) FAIL/g)].map((m) => m[1]!) };
}
async function stallsAndYouKeepItOpen(w: Awaited<ReturnType<typeof opened>>, ...requests: Standing[][]): Promise<void> {
  await stops(w, ...requests);
  const held = stops(w, ...requests);
  await vi.waitFor(() => expect(w.delivery.waiting.get('S1')?.size, 'the stop waits for your answer').toBeGreaterThan(0), 30_000);
  const [stalled] = (await w.record.raw(`SELECT id FROM asks WHERE status = 'open'`)) as { id: string }[];
  await w.asks.answer({ ...w.core, writer: 'app' }, `ask:${stalled!.id}`, { option: 'keep', token: 'click' });
  await w.record.append(w.core, { v: 1, id: ulid(Date.UTC(2026, 10, 1)), kind: 'delivery.outcome', ts: Date.UTC(2026, 10, 1), data: { delivery: `ask:${stalled!.id}`, via: 'next_prompt', outcome: 'delivered' } });
  for (const wake of w.delivery.waiting.get('S1') ?? []) wake();
  await held;
}

it('a failing check two requests share is told for the older one once nothing more is sent back for the newer one', () => idle(async (w) => {
  await stallsAndYouKeepItOpen(w, [PARSES], [PARSES]);
  expect((await stops(w, [PARSES], [PARSES])).sentBack, 'the older one still fails it').toEqual(['parses']);
}));

it('a check that starts to fail two requests is told, though nothing more is sent back for the newer of them', () => idle(async (w) => {
  await stallsAndYouKeepItOpen(w, [], [TOTALS]);
  expect((await stops(w, [PARSES], [TOTALS, PARSES])).sentBack).toEqual(['parses']);
}));

it('a slow check that fails two requests after the stop wakes the session, though nothing more is sent back for the newer of them', () => idle(async (w) => {
  await stallsAndYouKeepItOpen(w, [], [TOTALS]);
  const { claims: [older, newer], sentBack } = await stops(w, [PENDING], [TOTALS, PENDING]);
  expect(sentBack).toEqual([]);
  w.waits();
  w.stands.set(older!, [FAILED]);
  await w.lands(newer!, TOTALS, FAILED);
  expect(w.woken).toEqual([expect.stringMatching(TOLD)]);
}));

it('a claim that turns green between two alike failures starts the count again', () => idle(async (w) => {
  await w.lands(await w.stopped(), FAILED);
  w.waits();
  await w.lands(await w.stopped(), { ...PENDING, result: 'PASS' });
  await w.lands(await w.stopped(), FAILED);
  expect(w.woken).toHaveLength(2);
  expect(await w.asked()).toEqual([]);
}));
