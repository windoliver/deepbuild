import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { headKey, LandingJudge } from '../src/landing-judge.js';

const YOU = { writer: 'app', actor: 'you', scope: 'you' } as const;
const DAY = 86_400_000;
const [MAIN, HEAD, NEXT] = ['0', '1', '2'].map((c) => c.repeat(40)) as [string, string, string];
const change = { repo: 'acme/shop', checkout: '/shop', main: MAIN, head: HEAD, pr: 7, from: { repo: 'sam/shop', branch: 'change' }, issue: 101, login: 'sam', claim: 'claim:01K74FKZVK8Q2X5R7M3N9P4T6W' };
let dir: string;
let record: RecordStore;
let asks: Asks;
let judge: LandingJudge;
let now: number;
let github: () => Promise<boolean>;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-landing-yes-'));
  now = Date.now();
  record = await openRecord({ path: join(dir, 'ledger.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  github = async () => false;
  judge = new LandingJudge({ options: () => ({ services: { record, asks, now: () => now, github: { trusted: () => github() } } }) } as unknown as ConstructorParameters<typeof LandingJudge>[0]);
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

const held = async (head = HEAD): Promise<string> => {
  const { asks: [handle, ...more] } = (await judge.untrustedHead({ ...change, head }))!;
  expect(more).toEqual([]);
  return handle!;
};
const trusted = (head = HEAD): Promise<boolean> => judge.trusts({ ...change, head }, 'head');
const questions = async (): Promise<{ question: string; status: string }[]> => await record.raw('SELECT question, status FROM asks ORDER BY created') as { question: string; status: string }[];

it('your yes counts for the commit you were asked about alone, and you are asked about it once', async () => {
  const first = await held();
  expect(await held()).toBe(first);
  expect(await questions()).toEqual([{ question: "PR #7 for #101, opened by sam, holds a commit that isn't yours. Let it land once its checks pass?", status: 'open' }]);
  expect(await record.raw(`SELECT json_extract(data, '$.may_answer') AS may_answer, json_extract(data, '$.where') AS shows, json_extract(data, '$.steps[1]') AS covers FROM events WHERE kind = 'ask.created'`)).toEqual([{ may_answer: 'trusted_path', shows: `https://github.com/acme/shop/compare/${MAIN.slice(0, 12)}...${HEAD.slice(0, 12)}`, covers: expect.stringContaining(`covers commit ${HEAD.slice(0, 12)} alone`) }]);
  expect(await trusted()).toBe(false);
  await asks.answer(YOU, first, { option: 'done', token: 'click' });
  expect([await trusted(), await trusted(NEXT)]).toEqual([true, false]);
  expect(await held(NEXT)).not.toBe(first);
});

it.each(['wait', 'its deadline'])('%s is no yes, and you are not asked about that commit again', async (said) => {
  const asked = await held();
  if (said === 'wait') await asks.answer(YOU, asked, { option: 'wait', token: 'click' });
  else {
    now += 3 * DAY;
    await asks.tick();
  }
  expect(await questions()).toEqual([expect.objectContaining({ status: said === 'wait' ? 'answered' : 'defaulted' })]);
  expect(await trusted()).toBe(false);
  expect(await judge.untrustedHead({ ...change })).toMatchObject({ asks: [asked], left: true });
});

it('a question about the newest commit stays until nothing is left to answer, and one about an older commit goes at once', async () => {
  await held();
  await judge.headMoved(change);
  expect(await questions()).toMatchObject([{ status: 'open' }]);
  await judge.headMoved({ ...change, head: NEXT });
  expect(await questions()).toMatchObject([{ status: 'moot' }]);
  await judge.untrustedHead({ ...change, head: NEXT });
  await judge.headMoved({ ...change, head: '' });
  expect(await questions()).toMatchObject([{ status: 'moot' }, { status: 'moot' }]);
  await held();
  await judge.headMoved(change, true);
  expect((await questions()).map((q) => q.status)).toEqual(['moot', 'moot', 'moot']);
});

it('once another attempt won its race, the question about a head goes, and none is asked', async () => {
  await held();
  const lost = (): ReturnType<LandingJudge['untrustedHead']> => judge.untrustedHead({ ...change }, true);
  expect([await lost(), await lost()]).toEqual(Array(2).fill({ why: expect.stringContaining('untrusted head: '), asks: [] }));
  expect(await questions()).toEqual([expect.objectContaining({ status: 'moot' })]);
});

it("your yes to an agent's question is no yes to this one, whatever key the agent gave it", async () => {
  const theirs = await asks.raise({ writer: 'mcp:S1', actor: 'you', scope: 'you', session: 'S1', agent: 'claude-code' }, 'deep_ask.unblock', {
    kind: 'unblock', may_answer: 'verified_channel', question: 'Is the login page done?', options: [{ id: 'done', label: 'Yes', decision: 'none' }, { id: 'wait', label: 'No', decision: 'none' }],
    recommended: 'done', default: 'wait', deadline: now + DAY, fallback: 'you', provisional: false, owner: 'you', key: headKey('acme/shop', 7), pinned_to: { kind: 'commit', ref: HEAD },
    steps: ['Open the login page'], where: 'the browser', why: 'the login page', unblocks: [change.claim], proves: 'login',
  });
  await asks.answer(YOU, theirs, { option: 'done', token: 'click' });
  expect(await trusted()).toBe(false);
  expect(await held()).not.toBe(theirs);
});

it("while GitHub can't be read you are asked nothing, and once it names the account as yours the question goes", async () => {
  github = () => Promise.reject(Error('the forge answered 502'));
  expect(await judge.untrustedHead({ ...change })).toEqual({ why: expect.stringContaining('the forge answered 502'), asks: [], unread: true });
  expect(await questions()).toEqual([]);
  github = async () => false;
  await held();
  github = async () => true;
  expect(await judge.untrustedHead({ ...change })).toBeUndefined();
  expect(await questions()).toEqual([expect.objectContaining({ status: 'moot' })]);
});
