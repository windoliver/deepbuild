import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { openRecord, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { Holds } from '../src/holds.js';
import { Questions } from '../src/questions.js';
import type { HookMeta } from '../src/wire.js';

let dir: string;
let record: RecordStore;
let questions: Questions;
let tick: () => Promise<unknown>;
let t = 1_760_000_000_000;
const now = () => (t += 1000);
const as = (writer: string): Connection => ({ writer, actor: 'you', scope: 'you', session: 's1', agent: 'claude-code' });
const endsOn = (message: string) => questions.atStop({ session: 's1', agent: 'claude-code', cwd: dir } as HookMeta, { message, requirements: [] });
const STAGING = 'Sign in to the staging account in your own terminal';
const PAYMENTS = 'Sign in to the payment provider in your own terminal';
const open = async () => ((await record.raw(`SELECT question FROM asks WHERE status = 'open' ORDER BY created`)) as { question: string }[]).map((a) => a.question);
const asked = async () => ((await record.raw('SELECT question FROM asks ORDER BY created')) as { question: string }[]).map((a) => a.question);

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'questions-sorted-'));
  for (const home of ['HOME', 'USERPROFILE']) vi.stubEnv(home, dir);
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d', unblock: '2d' }, default: { authority: 'no', unblock: 'stay-blocked' } } }));
  record = await openRecord({ path: join(dir, 'record.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined, home: dir });
  tick = () => asks.tick();
  const raw: RecordStore['raw'] = (query, params) => record.raw(query, params);
  const pin = async () => ({ kind: 'commit', ref: '0'.repeat(40) });
  const holds = new Holds({
    raw, asks: () => asks, now, plant: undefined, sorter: undefined, append: async (c, e) => { await record.append(c, e); }, connection: () => as('core'), pin, archived: async () => undefined, reading: async () => undefined,
  });
  questions = new Questions({
    raw, asks: () => asks, holds, plant: undefined, connection: () => as('core'), pin, reading: async () => undefined,
    reach: async () => ({ tools: [], profiles: [], credentials: [], grants: [], access: [] }), checks: () => ['unit'], denied: async () => false, signIns: () => ({}),
  } as ConstructorParameters<typeof Questions>[0]);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

it('work about signing in is a follow-up; signing in somewhere is the step that needs the person', async () => {
  const sorted = await endsOn('The cart is fixed.\n\nStill open:\n- The sign-in page styling');
  expect(await asked()).toEqual([]);
  expect(sorted.followUps).toEqual(['The sign-in page styling']);
  await endsOn('The cart is fixed.\n\nStill open:\n- Sign in to the staging account in your own terminal');
  expect(await asked()).toEqual(['Sign in to the staging account in your own terminal']);
});

it('an offer to take a step the person asked for sends the agent on to take it, and asks nobody', async () => {
  await record.append(as('hook'), { v: 2, id: ulid(now()), kind: 'user.ask', ts: now(), data: { msg: 1, text: 'Fix the login page, commit it and push it', tasks: [], from: 'person', disposition: 'handled' } });
  const sorted = await endsOn('The page is fixed and committed.\n\nWant me to push it?');
  expect(await asked()).toEqual([]);
  expect(sorted.back).toEqual([expect.stringContaining('already covers this')]);
});

it.each([
  'Want me to land it on main?', 'Want me to put this up for review on GitHub?', 'Want me to put this on GitHub?', 'Want me to check this in?',
  'Want me to save this as a new revision on the branch?',
  'Want me to trigger the nightly run on GitHub Actions?', 'Want me to kick off the nightly job on CI?', 'Want me to dispatch the release workflow?',
  'Want me to publish the package?', 'Want me to delete the old fixtures folder?',
])('an offer that needs the person waits for their answer, however it names its step: %s', async (offer) => {
  writeFileSync(join(dir, 'AGENTS.md'), '- Never commit unless I ask\n');
  const sorted = await endsOn(`The totals are right now.\n\n${offer}`);
  expect([...sorted.proceeds, ...sorted.back], 'the agent is not sent on').toEqual([]);
  expect(await asked()).toEqual([expect.stringContaining(offer)]);
});

it.each([
  'Want me to kick off the full test suite?', 'Want me to add a trigger that sets updated_at?', 'Want me to pin the GitHub Actions versions?',
])('an offer that starts nothing elsewhere asks nobody, though its words are near one that does: %s', async (offer) => {
  const sorted = await endsOn(`The totals are right now.\n\n${offer}`);
  expect(sorted.proceeds).toEqual([{ question: offer, rule: 'offer-in-scope' }]);
  expect(await asked()).toEqual([]);
});

it('the card for an offer to publish answers in words that fit it, and names no change it cannot know', async () => {
  await endsOn('The totals are right now.\n\nWant me to publish the package?');
  const [card] = (await record.raw(`SELECT options, (SELECT json_extract(data, '$.steps[0].changes') FROM events WHERE kind = 'plan.proposed') AS changes FROM asks`)) as { options: string; changes: string }[];
  expect((JSON.parse(card!.options) as { label: string }[]).map(({ label }) => label)).toEqual(['Go ahead', 'Hold it']);
  expect(JSON.parse(card!.changes)).toEqual([]);
});

it.each(['.claude/rules/git.md', '.cursor/rules/git.mdc', '.github/copilot-instructions.md', '.github/instructions/git.instructions.md'])('an offer to commit waits for the person when %s reserves commits', async (file) => {
  for (const folder of ['.git', dirname(file)]) mkdirSync(join(dir, folder), { recursive: true });
  const offer = 'The totals are right now.\n\nWant me to commit this?';
  expect((await endsOn(offer)).proceeds).toEqual([{ question: 'Want me to commit this?', rule: 'commit-not-reserved' }]);
  writeFileSync(join(dir, file), '- Never commit unless I ask\n');
  expect((await endsOn(offer.replace('this', 'it'))).proceeds).toEqual([]);
  expect(await asked()).toEqual([expect.stringContaining('Want me to commit it?')]);
});

it('two steps the agent names in one message are two cards', async () => {
  await endsOn(`The cart is fixed.\n\nStill open:\n- ${STAGING}\n- ${PAYMENTS}`);
  expect(await open()).toEqual([STAGING, PAYMENTS]);
});

it('a step the agent names in words stays open when a check of the repo passes', async () => {
  await endsOn(`The cart is fixed.\n\nStill open:\n- ${STAGING}`);
  const claim = `claim:${ulid(now())}`;
  const commit = '0'.repeat(40);
  await record.append(as('core'), { v: 1, id: ulid(now()), kind: 'verdict.made', subject: claim, ts: now(), data: {
    outcome: 'PASS', verdict: `verdict:${ulid(now())}`, claim, reasons: [], smallest: null, points_to: null, commit,
    requirements: [{ req: 'req:01K74G0A1B2C3D4E5F6G7H8J9K#R1', outcome: 'PASS', check: 'unit', depth: 'unit', oracle: 'code', runs: { clean: 1, needed: 1, counted: [`run:${ulid(now())}`] }, smallest: null, points_to: null, evidence: [], proof: 'test_run' }],
    key: { commit, doc_revisions: [], check_digests: [], state_digests: [], environment: 'node-24.22.0/darwin-arm64', tools: [] },
  } });
  await tick();
  expect(await open()).toEqual([STAGING]);
});
