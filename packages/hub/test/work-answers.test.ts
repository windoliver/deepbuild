import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askSources } from '@deepbuild/asks';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { Work } from '../src/work.js';

type Obj = Record<string, unknown>;
const ASK = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6W';
const ATTEMPT = { attempt: 1, run: 'run:1', agent: 'claude-code', model: null, worktree: '/w', branch: 'b', reason: 'first', brief: null, started: 1, ended: null };

let dir: string;
let record: RecordStore;
let work: Work;
let ts: number;

const append = async (kind: string, data: object, o: { subject?: string; session?: string; v?: number; writer?: string } = {}): Promise<string> => {
  const id = ulid(++ts);
  await record.append({ writer: o.writer ?? 'core', actor: 'you', scope: 'you', ...(o.session ? { session: o.session, agent: 'claude-code' } : {}) }, { v: o.v ?? 1, id, kind, ts, ...(o.subject ? { subject: o.subject } : {}), data: data as never });
  return `ask:${id}`;
};
const question = (source: string, more: Obj, session?: string): Promise<string> =>
  append('ask.created', { ...(askSources().find((row) => row.source === source)!.fixture.ask as object), deadline: ts + 86_400_000, ...more }, { v: 6, ...(session ? { session } : {}) });

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-work-answers-'));
  ts = Date.now();
  record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  work = new Work({
    raw: (query: string, params?: never[]) => record.raw(query, params), now: () => ++ts, plant: undefined,
    starts: () => ({ sessionOfRun: () => 'S1' }), sized: async () => new Set(),
  } as never);
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

it('a run its breaker paused goes on once you undo the default that kept it paused and say so', async () => {
  const breaker = () => (work as unknown as { runBreakerOf(ask: string): Promise<{ raised: string | null; level: number }> }).runBreakerOf(ASK);
  const key = sha256Hex(canonicalize({ kind: 'work.run_breaker', ask: ASK, level: 0 } as unknown as JsonValue));
  const asked = await question('work.run_breaker', { key });
  expect(await breaker()).toMatchObject({ raised: 'open', level: 0 });
  await append('ask.defaulted', { answer: 'stay', plan_hash: null, decision: 'none' }, { subject: asked });
  expect(await breaker()).toMatchObject({ raised: 'left' });
  await append('default.undone', { deadline: ts + 86_400_000 }, { subject: asked });
  expect(await breaker()).toMatchObject({ raised: 'open' });
  await append('ask.answered', { answer: 'resume', plan_hash: null, decision: 'none', via: 'card', verified: true, on: { kind: 'evidence', ref: '0'.repeat(64) }, token: 'click', words: null, image: null }, { subject: asked, v: 4 });
  expect(await breaker()).toMatchObject({ raised: null, level: 1 });
});

it("the next attempt's brief carries what the person answered in the last one, and which defaults stand", async () => {
  await append('session.start', { agent: 'claude-code', worktree: dir, branch: 'b', thread: 'S1' }, { session: 'S1', writer: 'hook' });
  const answered = await question('deep_ask.choice', { key: '1'.repeat(64) }, 'S1');
  await append('ask.answered', { answer: 'files', plan_hash: null, decision: 'none', via: 'card', verified: true, on: { kind: 'evidence', ref: '0'.repeat(64) }, token: 'click', words: 'one per day', image: null }, { subject: answered, session: 'S1', v: 4 });
  const lapsed = await question('deep_ask.choice', { key: '2'.repeat(64), question: 'Which port?', options: [{ id: 'a', label: '3000', decision: 'none' }, { id: 'b', label: '4000', decision: 'none' }], default: 'a', recommended: 'a' }, 'S1');
  await append('ask.defaulted', { answer: 'a', plan_hash: null, decision: 'none' }, { subject: lapsed, session: 'S1' });
  const allowed = await append('ask.created', {
    ...(askSources().find((row) => row.source === 'deep_ask.choice')!.fixture.ask as object), kind: 'authority', may_answer: 'trusted_path', question: 'The agent offers: "Want me to send the price list?"', provisional: false,
    options: [{ id: 'approve', label: 'Send it', decision: 'allow' }, { id: 'decline', label: "Don't send it", decision: 'deny' }], recommended: null, default: 'decline', deadline: ts + 86_400_000, key: '3'.repeat(64),
  }, { v: 6, session: 'S1' });
  await append('ask.answered', { answer: 'approve', plan_hash: null, decision: 'allow', via: 'card', verified: true, on: { kind: 'evidence', ref: '0'.repeat(64) }, token: 'click', words: null, image: null }, { subject: allowed, session: 'S1', v: 4 });
  const said = await (work as unknown as { answersOf(list: unknown[]): Promise<string[]> }).answersOf([ATTEMPT]);
  const brief = (work as unknown as { brief(...args: unknown[]): string }).brief(7, { title: 'Save the totals', body: '' }, [ATTEMPT], 'b', false, undefined, [], said);
  expect(brief).toContain('The person answered "Keep the store on SQLite or plain files?": Plain files: one per day.');
  expect(brief).toContain('Nobody answered "Which port?" in time, so its default applies: 3000.');
  expect(brief).toContain('The person answered "The agent offers: "Want me to send the price list?"": Send it.');
});
