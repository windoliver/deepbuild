import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askSources } from '@deepbuild/asks';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionState } from '../src/session-state.js';
import { Silence } from '../src/silence.js';
import { Starts } from '../src/starts.js';
import { ulid } from '../src/wire.js';
import { Work } from '../src/work.js';
import { headKey, UNTRUSTED_PROJECT } from '../src/landing-judge.js';

type Obj = Record<string, unknown>;
interface Attempt { issue: number; run: string; session: string; branch: string; worktree: string }
interface Round { landed: Obj[]; held: Obj[]; sent_back: Obj[]; stopped: Obj | null }

const ASK = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6W';
const REPO = 'maya/shop';
const SECOND = 1000;
const MIN = 60 * SECOND;
const NOTHING: Round = { landed: [], held: [], sent_back: [], stopped: null };

let dir: string;
let shop: string;
let record: RecordStore;
let work: Work;
let sessions: SessionState;
let now: number;
let approval: Obj & { issues: number[] };
let pulls: { number: number; of: Attempt; merged?: number; closed?: boolean; login?: string; fork?: string; head?: string }[];
let refused: number | undefined;
let whileRead: (() => void) | undefined;
let shut: Set<number>;
let rounds: (() => Promise<Round>)[];
let refusal: string | undefined;
let pushed: string[];
let stopped: string[];
let checking: Set<string>;
let nameless: boolean;
let reads: string[];
let asked: string[];
let scores: Record<string, number>;
let named: string[];
let prompts: string[];
let awake: boolean[];
let planFreeAt: number | undefined;
let bound: string;
let planned: Record<number, string>;
let processes: { reads: number; spent: number | undefined; windowSpent: boolean; slept: number };
let working: { issue: number; id: string; agent: string; line: string[] }[];
let start: (issue: number) => Obj;
let hub: () => Work;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const append = async (kind: string, data: object, o: { v?: number; subject?: string; session?: string; by?: 'core' } = {}): Promise<void> => {
  await record.append({ writer: o.by ?? (o.session ? 'hook' : 'core'), actor: 'you', scope: 'you', ...(o.session ? { session: o.session, agent: 'claude-code' } : {}) }, { v: o.v ?? 1, id: ulid(++now), kind, ts: now, ...(o.subject ? { subject: o.subject } : {}), data: data as never });
};
const step = (a: Attempt, attempt: number, more: Obj): Promise<void> => append('work.attempt', {
  ask: ASK, step: 'started', issue: a.issue, attempt, run: a.run, agent: 'claude-code', model: null, worktree: a.worktree, branch: a.branch, reason: 'first', cause: 'none', verdict: null, brief: null, score: null, claim: null, ...more,
}, { v: 3, subject: ASK });

async function attempt(issue: number, before?: Attempt, n = before ? 2 : 1): Promise<Attempt> {
  const run = `run:${ulid(++now)}`;
  const branch = before?.branch ?? `deep/${issue}${n > 1 ? `-${n}` : ''}`;
  const a: Attempt = { issue, run, session: `S${run.slice(4)}`, branch, worktree: before?.worktree ?? join(dir, `tree-${issue}-${n}`) };
  if (!before) {
    git(shop, 'worktree', 'add', '-q', '-b', branch, a.worktree, 'main');
    writeFileSync(join(a.worktree, `${issue}.txt`), 'done\n');
    git(a.worktree, 'add', '-A');
    git(a.worktree, 'commit', '-q', '-m', `Do #${issue}`);
  }
  await step(a, n, {});
  await append('session.start', { agent: 'claude-code', worktree: a.worktree, branch, thread: a.session }, { session: a.session });
  return a;
}
const turnEnds = (a: Attempt, more: Obj = {}): Promise<void> =>
  append('agent.stop', { turn: 1, did_work: true, claim: true, cause: 'unknown', usage: null, outcome: 'finished', ...more }, { v: 5, subject: `session:${a.session}`, session: a.session });
const opens = (of: Attempt): void => { pulls.push({ number: 100 + pulls.length, of }); };
const prOf = (a: Attempt): { pr: number; issue: number } => ({ pr: pulls.find((p) => p.of.branch === a.branch)!.number, issue: a.issue });
const lands = async (...all: Attempt[]): Promise<Round> => {
  const main = git(shop, 'rev-parse', 'main');
  for (const a of all) {
    await append('landing.made', { step: 'landed', repo: REPO, ...prOf(a), head: git(shop, 'rev-parse', a.branch), main, commit: main, tree: null, claim: null, outcome: 'PASS', files: [], open: [] });
    pulls.find((p) => p.of.branch === a.branch)!.merged = now;
  }
  return { ...NOTHING, landed: all.map((a) => ({ ...prOf(a), commit: main })) };
};
const pass = async (after = 6 * SECOND): Promise<boolean> => {
  now += after;
  return (work as unknown as { pass(): Promise<boolean> }).pass();
};
const ends = async (): Promise<Obj[]> => ((await record.raw(`SELECT data FROM events WHERE kind = 'work.attempt' AND json_extract(data, '$.step') = 'ended' ORDER BY log_pos`)) as { data: string }[])
  .map((e) => JSON.parse(e.data) as Obj).map(({ issue, attempt: n, cause, verdict }) => ({ issue, attempt: n, cause, verdict }));
const row = async (issue: number): Promise<Obj | undefined> => (await work.show({})).runs[0]!.issues.find((r) => r.issue === issue) as Obj | undefined;

const judge = (a: Attempt, claim: string | null = null, outcome = 'PASS'): Promise<void> => {
  const main = git(shop, 'rev-parse', 'main');
  return append('landing.made', { step: 'judged', repo: REPO, ...prOf(a), head: git(shop, 'rev-parse', a.branch), main, commit: main, tree: null, claim, outcome, files: [], open: [] });
};
const answer = (said: string): Promise<void> =>
  append('ask.answered', { answer: said, plan_hash: null, decision: 'none', via: 'card', verified: true, on: { kind: 'evidence', ref: '0'.repeat(64) }, token: 'click', words: null, image: null }, { subject: asked.at(-1)!, v: 4 });
const rows = (): Promise<unknown[]> => Promise.all(approval.issues.map(row));
const untrusted = (a: Attempt): Obj => ({ ...prOf(a), reason: `BLOCKED; ${UNTRUSTED_PROJECT}`, unblocks: ['Open the shop once and say you trust it.'], claim: 'claim:1' });

const request = async (_api: string, path: string): Promise<Response> => {
  reads.push(path);
  if (path.startsWith(`/repos/${REPO}/pulls?`)) {
    if (refused) return Response.json({ message: 'You have exceeded a secondary rate limit.' }, { status: refused });
    const listed = Response.json(pulls.toReversed().map((p) => ({ number: p.number, body: `Closes #${p.of.issue}`, state: p.merged || p.closed ? 'closed' : 'open', merged_at: p.merged ? new Date(p.merged).toISOString() : null, user: { login: p.login ?? 'maya' }, base: { ref: 'main', repo: { full_name: REPO } }, head: { ref: p.of.branch, sha: p.head ?? git(shop, 'rev-parse', p.of.branch), repo: { full_name: p.fork ?? REPO } } })));
    whileRead?.();
    return listed;
  }
  if (path.endsWith('/blocked_by')) return Response.json([]);
  if (path === '/user' && nameless) return Response.json({ message: 'Resource not accessible by integration' }, { status: 403 });
  const issue = /\/issues\/(\d+)$/.exec(path)?.[1];
  return Response.json(issue ? { number: Number(issue), title: 'Save the totals', body: planned[Number(issue)] ?? '', state: shut.has(Number(issue)) ? 'closed' : 'open' } : { login: 'maya' });
};

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-work-settles-'));
  shop = join(dir, 'shop');
  now = Date.now();
  planned = {};
  [pulls, rounds, pushed, stopped, reads, asked, scores, refusal, checking, named, shut, prompts, refused, whileRead, awake, planFreeAt, bound, working] = [[], [], [], [], [], [], {}, undefined, new Set(), [], new Set(), [], undefined, undefined, [], undefined, 'version', []];
  processes = { reads: 0, spent: 0, windowSpent: false, slept: 0 };
  nameless = false;
  start = () => ({ status: 'refused', reason: 'this test starts no other attempt', bound });
  git(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(dir, 'init', '-q', '-b', 'main', 'shop');
  git(shop, 'remote', 'add', 'origin', join(dir, 'origin.git'));
  git(shop, 'commit', '-q', '--allow-empty', '-m', 'Start the shop');
  git(shop, 'push', '-q', 'origin', 'main');
  const base = git(shop, 'rev-parse', 'main');
  record = await openRecord({ path: join(dir, 'ledger.db'), now: () => now });
  await append('work.run', { ask: ASK, step: 'asked', scope: 'work #7 and #8' }, { subject: ASK });
  approval = { ask: ASK, at: now, repo: shop, issues: [7], agents: ['claude-code'], at_once: 2, until: null };
  const attempts = async (): Promise<Attempt[]> => ((await record.raw(`SELECT data FROM events WHERE kind = 'work.attempt' AND json_extract(data, '$.step') = 'started'`)) as { data: string }[]).map((e) => JSON.parse(e.data) as Attempt);
  sessions = new SessionState({ services: { now: () => now, record, gate: { atWork: (claim: string) => checking.has(claim) } }, delivery: () => ({ routes: new Map() }), judging: () => ({ kept: new Map() }) } as never);
  hub = () => new Work({
    request, api: 'http://forge.invalid', token: async () => 'a-token', repoOf: () => REPO, plant: undefined,
    raw: (query: string, params?: never[]) => record.raw(query, params), appendCore: (kind: string, data: Obj, o?: Obj) => append(kind, data, o), now: () => now,
    awake: (_run: string, on: boolean) => { awake.push(on); },
    score: async (claim: string) => ({ unit: 'ms', better: 'lower', reading: scores[claim] ?? null, base: null }), sized: async () => new Set(), spaces: () => ({ idAt: () => undefined }), mustRun: async () => undefined, goesOn: (session: string, stop: never) => sessions.goesOn(session, stop), yours: () => named, working: async () => working,
    silence: new Silence({
      now: () => now, awake: () => now, raw: (query, params) => record.raw(query, params as never[]), plant: undefined, word: (session) => sessions.wordOf(session), transcript: () => undefined,
      waits: (session) => sessions.waits(session), slept: async () => processes.slept, pidOf: () => 1, spent: async (roots) => { processes.reads++; return roots.map(() => processes.spent); }, stop: async (run) => { stopped.push(run); },
    }),
    deadEnds: { record: async () => undefined, passed: async () => undefined, of: async () => [] },
    asks: () => ({ raise: async (_who: Obj, _source: string, ask: Obj) => { await append('ask.created', ask, { v: 6 }); asked.push(`ask:${(await record.raw(`SELECT id FROM events WHERE kind = 'ask.created' ORDER BY log_pos DESC LIMIT 1`) as { id: string }[])[0]!.id}`); return asked.at(-1); } }),
    landing: () => ({ again: async () => undefined, work: () => (rounds.shift() ?? (async () => NOTHING))(), pushAndOpen: async (_: string, r: { branch: string }) => { pushed.push(r.branch); return refusal; } }),
    starts: () => ({
      approvalOf: async () => approval, pastEnd: () => false, planHeld: (a: Obj) => (planFreeAt !== undefined || (processes.windowSpent && a.plan_share === 100) ? 'the next plan window' : undefined), planFreeAt: () => planFreeAt, modelOf: () => undefined, live: (run: string) => !stopped.includes(run), sessionOfRun: (run: string) => `S${run.slice(4)}`, runOf: () => undefined,
      endOf: async () => ({ never: false }), stop: async (run: string) => { stopped.push(run); }, refused: async (_: string, reason: string, __: string, about: Obj, told: string[]) => { if (!told.includes(reason)) await append('start.refused', { caller: 'the work run', bound: 'version', reason: reason.slice(0, 8000), repo: shop, agent: 'claude-code', ...about }); }, runStart: async (r: { prompt: string; issue: number }) => { prompts.push(r.prompt); return start(r.issue); }, asAgent: (_: string, push: (token: undefined) => Promise<unknown>) => push(undefined),
      treeOf: async (run: string) => { const a = (await attempts()).find((x) => x.run === run); return { path: a?.worktree ?? shop, branch: a?.branch ?? 'deep/7', base }; },
    }),
  } as never);
  work = hub();
});
afterEach(async () => {
  work.close();
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

it('every attempt whose change landed ends, though one round landed them all', async () => {
  approval.issues = [7, 8];
  const [seven, eight] = [await attempt(7), await attempt(8)];
  opens(seven);
  opens(eight);
  rounds = [() => lands(seven, eight)];
  await pass();
  await pass();
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'PASS' }, { issue: 8, cause: 'PASS' }]);
  expect(stopped).toEqual([seven.run, eight.run]);
});

it('changes held because their project is not trusted ask you once, and your answer lands each, with no attempt started beside one', async () => {
  approval.issues = [7, 8, 9];
  const all = [await attempt(7), await attempt(8), await attempt(9)];
  all.forEach(opens);
  const held = async (): Promise<Round> => ({ ...NOTHING, held: all.map(untrusted) });
  rounds = [held, held, held];
  await pass();
  await pass();
  expect(asked).toHaveLength(1);
  expect(await rows()).toMatchObject([{ word: 'needs you' }, { word: 'needs you' }, { word: 'needs you' }]);
  await answer('done');
  rounds = [async () => {
    for (const a of all) await judge(a);
    return { ...(await lands(all[0]!, all[1]!)), stopped: { why: 'main is red' } };
  }, () => lands(all[2]!)];
  await pass();
  expect(await rows()).toMatchObject([{ word: 'working', waits_on: 'PR #100 to land' }, { word: 'working', waits_on: 'PR #101 to land' }, { word: 'queued', waits_on: 'PR #102 judged again' }]);
  await pass();
  expect(await row(9)).toMatchObject({ word: 'queued', waits_on: 'PR #102 judged again' });
  await pass(31 * SECOND);
  expect(await rows()).toMatchObject([{ word: 'PASS' }, { word: 'PASS' }, { word: 'working', waits_on: 'PR #102 to land' }]);
});

it("a trust question you left waiting isn't asked again, and holds only the changes held for trust", async () => {
  approval.issues = [7, 8, 9];
  const [seven, eight, nine] = [await attempt(7), await attempt(8), await attempt(9)];
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(seven)] })];
  await pass();
  await append('ask.defaulted', { answer: 'wait', plan_hash: null, decision: 'none' }, { subject: asked[0]! });
  opens(eight);
  opens(nine);
  await turnEnds(nine);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(eight)] }), async () => ({ ...NOTHING, held: [{ ...prOf(nine), reason: 'FAIL: R1 FAIL' }] })];
  await pass(31 * SECOND);
  await pass();
  expect(asked).toHaveLength(1);
  expect(await rows()).toMatchObject([{ word: 'queued', waits_on: 'you' }, { word: 'queued', waits_on: 'you' }, { word: 'sent back', waits_on: expect.stringContaining('this test starts no other attempt') }]);
});

it("a change that passed in another attempt's round while main was red gets no second attempt beside it", async () => {
  approval.issues = [7, 8];
  const [seven, eight] = [await attempt(7), await attempt(8)];
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(seven)] })];
  await pass();
  await answer('done');
  opens(eight);
  const red = async (): Promise<Round> => {
    await judge(seven);
    await judge(eight);
    return { ...NOTHING, stopped: { why: 'main is red' } };
  };
  rounds = [red, red];
  await pass(31 * SECOND);
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: 'PR #100 judged again' });
});

it('your answer has a change judged again once, though what still blocks it is no question for you', async () => {
  const seven = await attempt(7);
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(seven)] })];
  await pass();
  await answer('done');
  const blocked = async (): Promise<Round> => ({ ...NOTHING, held: [{ ...prOf(seven), reason: 'BLOCKED; no shellcheck on this machine' }] });
  rounds = [blocked, blocked];
  await pass();
  await pass(31 * SECOND);
  expect(rounds).toHaveLength(1);
  expect((await ends()).at(-1)).toMatchObject({ attempt: 1, cause: 'sent back past its rounds', verdict: 'BLOCKED; no shellcheck on this machine' });
  expect(await row(7)).toMatchObject({ waits_on: expect.stringContaining('this test starts no other attempt') });
});

it('a project you trusted once and trust no more asks you again', async () => {
  const seven = await attempt(7);
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(seven)] })];
  await pass();
  await answer('done');
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(seven), reason: 'FAIL: R1 FAIL' }] })];
  await pass();
  const again = await attempt(7, seven);
  git(again.worktree, 'commit', '-q', '--allow-empty', '-m', 'Fix it');
  rounds = [async () => ({ ...NOTHING, held: [untrusted(again)] })];
  await pass(31 * SECOND);
  await pass();
  expect(asked).toHaveLength(2);
  expect(await row(7)).toMatchObject({ word: 'needs you' });
});

it('a change that waits for your call once your answer had it judged again gets no attempt beside it', async () => {
  const seven = await attempt(7);
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(seven)] })];
  await pass();
  await answer('done');
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(seven), reason: 'INCONCLUSIVE; it reaches the published page', calls: ['ask:call'] }] })];
  await pass();
  expect(await row(7)).toMatchObject({ word: 'needs you', waits_on: 'you' });
});

it("an answer you gave while a change was being judged isn't asked for again: that change is judged again first", async () => {
  approval.issues = [7, 8];
  const [seven, eight] = [await attempt(7), await attempt(8)];
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(seven)] })];
  await pass();
  opens(eight);
  rounds = [async () => { await answer('done'); return { ...NOTHING, held: [untrusted(eight)] }; }, () => lands(seven, eight)];
  await pass(31 * SECOND);
  await pass();
  expect(asked).toHaveLength(1);
  expect(await rows()).toMatchObject([{ word: 'PASS' }, { word: 'PASS' }]);
});

const outside = (branch: string, more: Obj = {}): Attempt => {
  git(shop, 'branch', branch, 'main');
  const change: Attempt = { issue: 7, run: '', session: '', branch, worktree: '' };
  opens(change);
  Object.assign(pulls.at(-1)!, more);
  return change;
};

it("your own pull request from before the run asks you for the project's trust too, and your answer lands it", async () => {
  const mine = outside('mine');
  rounds = [() => Promise.reject(Error('the network is down')), async () => ({ ...NOTHING, held: [untrusted(mine)] })];
  await pass();
  await pass(31 * SECOND);
  expect(asked).toHaveLength(1);
  expect(await row(7)).toMatchObject({ word: 'needs you' });
  await answer('done');
  rounds = [() => lands(mine)];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'PASS' });
});

it('a race whose changes are all held for trust asks you once, and your answer lets the best of them land', async () => {
  Object.assign(approval, { attempts: 2 });
  const [one, two] = [await attempt(7), await attempt(7, undefined, 2)];
  const both = [one, two];
  both.forEach(opens);
  const held = async (): Promise<Round> => ({ ...NOTHING, held: both.map(untrusted) });
  rounds = [held, held];
  await pass();
  await pass();
  expect(asked).toHaveLength(1);
  expect(await row(7)).toMatchObject({ word: 'needs you' });
  await answer('done');
  scores = { 'claim:1': 9, 'claim:2': 4 };
  rounds = [async () => {
    await judge(one, 'claim:1');
    await judge(two, 'claim:2');
    return { ...NOTHING, held: both.map((a) => ({ ...prOf(a), reason: 'its race is open' })) };
  }, () => lands(two)];
  await pass();
  await pass();
  await pass();
  expect((await ends()).slice(2)).toMatchObject([
    { attempt: 1, cause: 'passed in its race' }, { attempt: 2, cause: 'passed in its race' }, { attempt: 1, cause: 'replaced by a better score' }, { attempt: 2, cause: 'PASS' },
  ]);
  expect(asked).toHaveLength(1);
});

it('a race goes on to its other attempts while one of its changes waits for you or was left waiting, and lands the best', async () => {
  Object.assign(approval, { attempts: 2 });
  const one = await attempt(7);
  opens(one);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(one)] })];
  await pass();
  await pass();
  expect(asked).toHaveLength(1);
  const starting = { waits_on: expect.stringContaining('this test starts no other attempt') };
  expect(await row(7)).toMatchObject(starting);
  await append('ask.defaulted', { answer: 'wait', plan_hash: null, decision: 'none' }, { subject: asked[0]! });
  await pass();
  expect(await row(7)).toMatchObject(starting);
  const two = await attempt(7, undefined, 2);
  opens(two);
  scores = { 'claim:2': 4 };
  rounds = [async () => {
    await judge(two, 'claim:2');
    return { ...NOTHING, held: [{ ...prOf(two), reason: 'its race is open' }] };
  }, () => lands(two)];
  await pass(31 * SECOND);
  await pass();
  await pass();
  expect((await ends()).at(-1)).toMatchObject({ attempt: 2, cause: 'PASS' });
});

it('a landing round that could not run is tried again half a minute later', async () => {
  const seven = await attempt(7);
  opens(seven);
  rounds = [() => Promise.reject(Error('the network is down')), async () => ({ ...NOTHING, stopped: { why: 'main is red' } }), () => lands(seven)];
  await pass();
  await pass(31 * SECOND);
  expect(await ends()).toEqual([]);
  await pass(31 * SECOND);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'PASS' }]);
});

it("a later attempt whose checks still run isn't ended on the last one's verdict", async () => {
  const first = await attempt(7);
  await step(first, 1, { step: 'ended', worktree: null, branch: null, reason: null, cause: 'sent back past its rounds', verdict: 'FAIL: R1 FAIL' });
  const second = await attempt(7, first);
  opens(second);
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(second), reason: 'FAIL: R1 FAIL' }] })];
  sessions.live.set(second.session, { claim: 'claim:1' } as never);
  checking.add('claim:1');
  await turnEnds(second);
  await pass();
  await pass();
  expect(await ends()).toHaveLength(1);
  expect(stopped).toEqual([]);
  checking.clear();
  await pass();
  expect((await ends()).slice(1)).toMatchObject([{ attempt: 2, cause: 'sent back past its rounds' }]);
});

it("a change isn't pushed while the hub still makes the claim of its turn's stop", async () => {
  const seven = await attempt(7);
  await turnEnds(seven);
  sessions.live.set(seven.session, { claiming: Promise.resolve([]) } as never);
  await pass();
  expect(pushed).toEqual([]);
  sessions.live.set(seven.session, {} as never);
  await pass();
  expect(pushed).toEqual(['deep/7']);
});

it('whether a turn has ended goes by when its events happened, not by the order the hub recorded them in', async () => {
  approval.issues = [7, 8];
  const [seven, eight] = [await attempt(7), await attempt(8)];
  const calls = (a: Attempt): Promise<void> => append('tool.before', { kind: 'shell', paths: [], command: 'git push', call: `toolu_${a.issue}`, late: true, matched: [] }, { v: 3, session: a.session });
  const recordedFirst = async (later: Promise<void>, earlier: () => Promise<void>): Promise<void> => {
    await later;
    now -= SECOND;
    await earlier();
    now += SECOND;
  };
  await recordedFirst(turnEnds(seven), () => calls(seven));
  await recordedFirst(calls(eight), () => turnEnds(eight));
  await pass();
  expect(pushed).toEqual(['deep/7']);
});

it('a turn that ended while its loop goes on is pushed after half an hour, also by a hub that has just started', async () => {
  await turnEnds(await attempt(7), { loop: { state: 'looping', due: null } });
  await pass(29 * MIN);
  await pass();
  expect(pushed).toEqual([]);
  await pass(MIN);
  await pass();
  expect(pushed).toEqual(['deep/7']);
});

it('a turn that died on an error is replaced once nothing continues it, unless its block is yours to clear', async () => {
  approval.issues = [7, 8];
  await turnEnds(await attempt(7), { outcome: 'failed', cause: 'tool_schema_rejected', owner: 'agent', signature: 'sig:0123456789abcdef' });
  await turnEnds(await attempt(8), { outcome: 'failed', cause: 'sign_in_required', owner: 'you', signature: 'sig:fedcba9876543210' });
  await pass(9 * MIN);
  await pass();
  expect(await ends()).toEqual([]);
  await pass(MIN);
  await pass(MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'stalled', verdict: 'its turn ended on an error: tool_schema_rejected' }]);
  expect(pushed).toEqual([]);
});

it("an attempt goes on beside a question DeepBuild asks of its own reading, and gives up its slot to one its work waits on", async () => {
  approval.issues = [7, 8];
  const seven = await attempt(7);
  const eight = await attempt(8);
  for (const [i, source] of ['issue.twice', 'lease.broken', 'promise.blocked', 'guard.overridden', 'switch.off'].entries()) {
    const sample = askSources().find((row) => row.source === source)!.fixture.ask as Obj;
    await append('ask.created', { ...sample, deadline: now + 1000 * MIN, key: String(i).repeat(64), ...(source === 'switch.off' ? { action: { kind: 'switch.off', repo: 'acme/shop', name: 'new-cart', deployed: '0'.repeat(40), task: 'task:cart', issue: 7 } } : {}) }, { v: 6, session: seven.session, by: 'core' });
  }
  await append('ask.created', { ...askSources().find((row) => row.source === 'deep_ask.unblock')!.fixture.ask as Obj, deadline: now + 1000 * MIN, key: '8'.repeat(64) }, { v: 6, session: eight.session, by: 'core' });
  await pass();
  expect(stopped).toEqual([eight.run]);
  expect(await ends()).toMatchObject([{ issue: 8, cause: 'gave up its slot', verdict: 'its issue waits on your answer' }]);
});

it.each([['drop', 'Drop it'], ['keep-both', 'Keep both'], ['checked', 'Checked']])("an agent's own question gives up its attempt's slot, though its first answer is named %s", async (id, label) => {
  const seven = await attempt(7);
  await append('ask.created', {
    ...askSources().find((row) => row.source === 'question.choice')!.fixture.ask as Obj, options: [{ id, label, decision: 'none' }, { id: 'other', label: 'Something else', decision: 'none' }],
    recommended: null, default: id, provisional: false, deadline: now + 1000 * MIN, key: '7'.repeat(64), subject: { point: 'card:the old column' },
  }, { v: 6, session: seven.session, by: 'core' });
  await pass();
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'gave up its slot', verdict: 'its issue waits on your answer' }]);
});

it('each attempt is told its issue on a line of its own, which names its session in your list', async () => {
  await pass();
  await step(await attempt(7), 1, { step: 'ended', worktree: null, branch: null, reason: null, cause: 'sent back past its rounds', verdict: 'FAIL: R1 FAIL' });
  await pass();
  expect(prompts.map((p) => p.split('\n')[0])).toEqual(['#7: Save the totals', '#7: Save the totals']);
});

const tried = (): string[] => prompts.map((p) => p.split(':')[0]!);

const trialsOver = async (seconds: number): Promise<number[]> => {
  const [began, at] = [now + 10 * SECOND, [] as number[]];
  while (now < began + seconds * SECOND) {
    const before = prompts.length;
    await pass(10 * SECOND);
    if (prompts.length > before) at.push((now - began) / SECOND);
  }
  return at.map(Math.round);
};
const uncovered = (): Obj => ({ status: 'refused', bound: 'version', reason: 'claude-code 9.9.9 is not a version its facts cover' });

it('an agent that cannot start is tried once for all its issues, then after 10 s, 20 s and so on up to 5 minutes, and each row says when', async () => {
  approval.issues = [7, 8, 9];
  start = uncovered;
  expect(await trialsOver(1000)).toEqual([0, 10, 30, 70, 150, 310, 610, 910]);
  expect(new Set(tried())).toEqual(new Set(['#7']));
  const says = /^its next try at \d{4}-\d\d-\d\d \d\d:\d\d; its start was refused: claude-code 9\.9\.9 is not a version/;
  expect(await rows()).toMatchObject([7, 8, 9].map(() => ({ word: 'queued', waits_on: expect.stringMatching(says) })));
});

it("a run whose starts are refused at its end, as a pause from another checkout refuses them, asks nothing in 20 minutes, where an uncovered version asks once", async () => {
  approval.issues = [7, 8];
  start = () => ({ status: 'refused', bound: 'end', reason: `you paused the run ${ASK}, so issue 7 doesn't start.` });
  await trialsOver(20 * 60);
  expect(asked).toEqual([]);
  start = uncovered;
  await trialsOver(20 * 60);
  expect(asked).toHaveLength(1);
});

it('a start that goes through sets the wait back to 10 s', async () => {
  [approval.issues, approval.at_once, start] = [[7, 8], 1, uncovered];
  expect(await trialsOver(60)).toEqual([0, 10, 30]);
  start = (issue) => ({ status: 'started', run: `run:${ulid(++now)}`, worktree: shop, branch: `deep/${issue}` });
  await pass(10 * SECOND);
  expect((await row(7))?.word).toBe('working');
  [approval.at_once, start] = [2, uncovered];
  expect(await trialsOver(30)).toEqual([0, 10, 30]);
  expect(tried().slice(-3)).toEqual(['#8', '#8', '#8']);
});

it("a start that fails holds its own issue only, with the error as its row's reason, and the next issue starts in the same pass", async () => {
  approval.issues = [7, 8];
  start = (issue) => { if (issue === 7) throw Error('EACCES: permission denied'); return { status: 'refused', reason: `#${issue} was tried` }; };
  await pass();
  expect(tried()).toEqual(['#7', '#8']);
  expect(await rows()).toMatchObject([{ waits_on: expect.stringContaining('EACCES: permission denied') }, { waits_on: expect.stringContaining('#8 was tried') }]);
  await pass(5 * SECOND);
  expect(tried()).toEqual(['#7', '#8']);
  await pass(5 * SECOND);
  expect(tried()).toEqual(['#7', '#8', '#7', '#8']);
  const reasons = async () => ((await record.raw(`SELECT json_extract(data, '$.reason') AS reason FROM events WHERE kind = 'start.refused'`)) as { reason: string }[]).map((e) => e.reason);
  expect(await reasons()).toEqual(['EACCES: permission denied']);
  start = () => { throw Error('ENOSPC: no space left on device'); };
  await pass(20 * SECOND);
  expect(await reasons()).toEqual(['EACCES: permission denied', 'ENOSPC: no space left on device', 'ENOSPC: no space left on device']);
});

it('a start that fails with a very long error is recorded once while it waits, and its row still says when it is next tried', async () => {
  start = () => { throw Error('the hook says no; '.repeat(1000)); };
  const recorded = async (): Promise<number> => (await record.raw(`SELECT 1 FROM events WHERE kind IN ('work.state', 'start.refused')`)).length;
  await pass();
  const once = await recorded();
  expect(once).toBe(2);
  await pass(2 * SECOND);
  await pass(2 * SECOND);
  expect(await recorded(), 'events after two passes that only waited').toBe(once);
  expect((await row(7))!.waits_on).toMatch(/^its next try at .*; its start was refused: the hook says no/);
});

it('a start that fails with a very long error of wide characters holds its own issue only', async () => {
  approval.issues = [7, 8];
  start = (issue) => { if (issue === 7) throw Error(`a${'\u{1F600}'.repeat(5000)}`); return { status: 'refused', reason: `#${issue} was tried` }; };
  await pass();
  expect(tried(), 'the issues tried in the pass of the error').toEqual(['#7', '#8']);
  expect((await row(7))!.waits_on).toContain('its start was refused: a\u{1F600}');
});

it('a hub that starts again tries a refused start at once', async () => {
  start = uncovered;
  await pass();
  await pass(SECOND);
  expect(tried()).toEqual(['#7']);
  work.close();
  work = hub();
  await pass(SECOND);
  expect(tried()).toEqual(['#7', '#7']);
});

it('an attempt whose pull request you close without merging ends, and says so', async () => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  expect(await ends()).toEqual([]);
  pulls[0]!.closed = true;
  await pass(MIN);
  await pass();
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'stalled', verdict: 'its pull request #100 was closed without merging' }]);
  expect([stopped, pushed]).toEqual([[seven.run], []]);
});

it('an attempt whose pull request you merge by hand ends once no landing claims that merge, and its issue says so', async () => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  pulls[0]!.merged = now;
  shut.add(7);
  await pass(30 * SECOND);
  expect(await ends(), 'its own landing may not be on the record yet').toEqual([]);
  await pass(MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'gave up its slot', verdict: 'its pull request #100 was merged by hand' }]);
  expect([stopped, pushed]).toEqual([[seven.run], []]);
  expect(await row(7)).toMatchObject({ word: 'closed', why: 'PR #100 was merged by hand, so no PASS covers it' });
});

it('an attempt that goes on from a branch you merged by hand is not ended by that older merge', async () => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  pulls[0]!.merged = now;
  await pass(2 * MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'gave up its slot' }]);
  await attempt(7, seven);
  await pass(2 * MIN);
  expect(await ends()).toMatchObject([{ issue: 7, attempt: 1 }]);
  expect(stopped).toEqual([seven.run]);
  expect(await row(7)).toMatchObject({ word: 'working' });
});

it('an issue whose change you merged by hand says so, though an earlier pull request of it was closed unmerged', async () => {
  const seven = await attempt(7);
  opens(seven);
  pulls[0]!.closed = true;
  opens(await attempt(7, seven));
  pulls[1]!.merged = now;
  shut.add(7);
  await pass(2 * MIN);
  expect(await row(7)).toMatchObject({ word: 'closed', waits_on: null, why: 'PR #101 was merged by hand, so no PASS covers it' });
});

it("a closed issue's row names the newest of its pull requests", async () => {
  const first = await attempt(7);
  opens(first);
  opens(first);
  Object.assign(pulls[0]!, { merged: now });
  Object.assign(pulls[1]!, { merged: now });
  shut.add(7);
  await pass(2 * MIN);
  expect(await row(7)).toMatchObject({ word: 'closed', waits_on: null, why: 'PR #101 was merged by hand, so no PASS covers it' });
  opens(first);
  await pass(MIN);
  expect(await row(7)).toMatchObject({ word: 'closed', waits_on: 'PR #102 to land', why: 'PR #101 was merged by hand, so no PASS covers it' });
});

it('an attempt you merge by hand and close at once gave up its slot, and is no crash', async () => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  pulls[0]!.merged = now;
  stopped.push(seven.run);
  await pass(SECOND);
  await pass();
  expect(await ends(), 'its own landing may not be on the record yet').toEqual([]);
  await pass(MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'gave up its slot', verdict: 'its pull request #100 was merged by hand' }]);
});

it.each([403, 502])('a merge by hand is no crash though the forge answers %i for the pull requests at first', async (status) => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  pulls[0]!.merged = now;
  stopped.push(seven.run);
  refused = status;
  for (let i = 0; i < 4; i++) await pass(10 * SECOND);
  expect(await ends()).toEqual([]);
  refused = undefined;
  await pass(MIN);
  await pass(MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'gave up its slot', verdict: 'its pull request #100 was merged by hand' }]);
});

it('an attempt that opens its pull request and closes while the pull requests are being read is no crash', async () => {
  const seven = await attempt(7);
  await pass();
  whileRead = () => {
    whileRead = undefined;
    now += 5 * SECOND;
    opens(seven);
    stopped.push(seven.run);
  };
  await pass(MIN);
  expect(await ends()).toEqual([]);
  rounds = [() => lands(seven)];
  await pass(MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'PASS' }]);
});

it("a hub that has just started works on nothing until the forge shows it the project's pull requests, and says why", async () => {
  refused = 502;
  await pass();
  await pass(MIN);
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: `${REPO}'s pull requests, which the forge answered 502 for` });
  expect(prompts).toEqual([]);
  refused = undefined;
  await pass(MIN);
  expect(prompts).toHaveLength(1);
});

it('an attempt whose own pull request you close ends saying so, though an earlier one of its branch was merged by hand', async () => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  Object.assign(pulls[0]!, { merged: now, head: git(shop, 'rev-parse', seven.branch) });
  await pass(2 * MIN);
  const next = await attempt(7, seven);
  git(next.worktree, 'commit', '-q', '--allow-empty', '-m', 'Do the rest of #7');
  opens(next);
  await turnEnds(next);
  await pass(MIN);
  expect(await ends()).toHaveLength(1);
  pulls[1]!.closed = true;
  await pass(MIN);
  await pass();
  expect(await ends()).toMatchObject([{ attempt: 1 }, { attempt: 2, cause: 'stalled', verdict: 'its pull request #101 was closed without merging' }]);
  expect(pushed).toEqual([]);
});

it('a branch brought up to date on the forge and merged by hand is not pushed again by the next attempt', async () => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  now += MIN;
  Object.assign(pulls[0]!, { merged: now, head: 'f'.repeat(40) });
  await pass(2 * MIN);
  const next = await attempt(7, seven);
  writeFileSync(join(next.worktree, 'rest.txt'), 'the other half\n');
  await turnEnds(next);
  await pass(MIN);
  expect(pushed).toEqual([]);
  expect(await ends()).toMatchObject([{ attempt: 1 }, { attempt: 2, cause: 'stalled', verdict: 'its turn ended with nothing committed on deep/7' }]);
});

it('an attempt that deleted its branch after a merge of it on the forge holds up no other issue of its run', async () => {
  approval.issues = [7, 8];
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  now += MIN;
  Object.assign(pulls[0]!, { merged: now, head: 'f'.repeat(40) });
  await pass(2 * MIN);
  const [next, eight] = [await attempt(7, seven), await attempt(8)];
  git(next.worktree, 'checkout', '-q', '-b', 'mine');
  git(next.worktree, 'branch', '-q', '-D', next.branch);
  await turnEnds(next);
  opens(eight);
  rounds = [() => lands(eight)];
  await pass(MIN);
  expect(pushed).toEqual([]);
  expect(await ends()).toMatchObject([{ issue: 7, attempt: 1 }, { issue: 8, attempt: 1, cause: 'PASS' }]);
});

it('an attempt that commits nothing of its edits on a branch you merged before ends, and says so', async () => {
  const seven = await attempt(7);
  opens(seven);
  await turnEnds(seven);
  await pass();
  pulls[0]!.merged = now;
  await pass(2 * MIN);
  const next = await attempt(7, seven);
  writeFileSync(join(next.worktree, 'rest.txt'), 'the other half\n');
  await turnEnds(next);
  await pass(MIN);
  expect(await ends()).toMatchObject([{ attempt: 1 }, { attempt: 2, cause: 'stalled', verdict: 'its turn ended with nothing committed on deep/7' }]);
  expect(pushed).toEqual([]);
});

it('a race with room for another attempt still says why a push was refused', async () => {
  Object.assign(approval, { attempts: 2, at_once: 1 });
  refusal = 'its push, which failed: Cannot create ref';
  await turnEnds(await attempt(7));
  await pass();
  expect(await row(7)).toMatchObject({ word: 'working', waits_on: refusal });
});

it("the forge is read once for a turn's end, however long its checks go on", async () => {
  const seven = await attempt(7);
  const pages = (): number => reads.filter((path) => path.includes('/pulls?')).length;
  await pass();
  sessions.live.set(seven.session, { claim: 'claim:1' } as never);
  checking.add('claim:1');
  await turnEnds(seven);
  await pass();
  expect(pages()).toBe(2);
  await pass();
  await pass();
  await pass();
  expect(pages()).toBe(2);
});

it("a push the agents' app gets no token for isn't made as you", async () => {
  const starts = new Starts({
    agentsApp: () => ({ app_id: 1, key: async () => 'a-key' }), forge: 'http://forge.invalid',
    credentials: { repoOf: () => REPO, sessionToken: () => Promise.reject(Error('502')), revoke: async () => undefined },
  } as never);
  await expect(starts.asAgent(shop, async (token) => { pushed.push(String(token)); })).rejects.toThrow("your agents' app no token");
  expect(pushed).toEqual([]);
});

const asksOfHead = async (a: Attempt, by?: string): Promise<Obj> => {
  const { pr } = prOf(a);
  const head = git(shop, 'rev-parse', a.branch);
  await append('ask.created', {
    kind: 'unblock', may_answer: 'trusted_path', question: `PR #${pr} holds a commit of sam's. Let it land?`, options: [{ id: 'done', label: 'Let it land', decision: 'none' }, { id: 'wait', label: 'Leave it waiting', decision: 'none' }],
    recommended: null, deadline: now + 1000 * MIN, fallback: 'you', default: 'wait', provisional: false, owner: 'you', key: headKey(REPO, pr), pinned_to: { kind: 'commit', ref: head },
    steps: ['Read what it changes'], where: 'GitHub', why: 'untrusted head', unblocks: ['claim:1'], proves: `the landing of PR #${pr}`,
  }, { v: 6, ...(by ? { session: by } : {}) });
  if (!by) asked.push(`ask:${(await record.raw(`SELECT id FROM events WHERE kind = 'ask.created' ORDER BY log_pos DESC LIMIT 1`) as { id: string }[])[0]!.id}`);
  return { ...prOf(a), reason: 'BLOCKED; untrusted head: sam pushed it', calls: [asked.at(-1)!] };
};
const fromSam = (): Attempt => outside('theirs', { login: 'sam', fork: 'sam/shop' });
const withdrawn = (handle: string): Promise<void> => append('ask.moot', { because: 'item_cleared', item: 'the landing of its pull request' }, { subject: handle, v: 3 });
const why = async (issue: number): Promise<unknown> => (await record.raw(`SELECT json_extract(data, '$.why') AS why FROM events WHERE kind = 'work.state' AND json_extract(data, '$.issue') = ? ORDER BY log_pos DESC LIMIT 1`, [issue]) as { why: string }[])[0]?.why;

it("an attempt's change that waits for your yes to its head shows that question, asks no other, and lands on the yes", async () => {
  const seven = await attempt(7);
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [await asksOfHead(seven)] })];
  await pass();
  await pass();
  expect(asked).toHaveLength(1);
  expect(await row(7)).toMatchObject({ word: 'needs you', waits_on: "you: PR #100 holds a commit of sam's. Let it land?" });
  await answer('done');
  rounds = [() => lands(seven)];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'PASS' });
});

it("another account's pull request shows its question on its issue, and your yes lands it, with no attempt started beside it", async () => {
  approval.issues = [7, 8];
  const eight = await attempt(8);
  const theirs = fromSam();
  opens(eight);
  const held = [await asksOfHead(theirs)];
  rounds = [async () => ({ ...(await lands(eight)), held }), async () => ({ ...NOTHING, held })];
  await pass();
  await pass();
  expect(await rows()).toMatchObject([{ word: 'needs you', waits_on: "you: PR #100 holds a commit of sam's. Let it land?" }, { word: 'PASS' }]);
  await append('ask.defaulted', { answer: 'wait', plan_hash: null, decision: 'none' }, { subject: asked[0]! });
  await pass();
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: 'you' });
  await append('default.undone', { deadline: now + 1000 * MIN }, { subject: asked[0]! });
  await answer('done');
  rounds = [() => lands(theirs)];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'PASS' });
  expect(await ends()).toHaveLength(1);
});

it("an attempt whose change is held because nobody could read who pushed it goes on, and lands once it can be read", async () => {
  const seven = await attempt(7);
  opens(seven);
  stopped.push(seven.run);
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(seven), reason: "BLOCKED; untrusted head: who pushed it couldn't be read", unread: true }] }), () => lands(seven)];
  await pass();
  expect([asked, await ends()]).toEqual([[], []]);
  expect(await row(7)).toMatchObject({ word: 'working', waits_on: expect.stringContaining("couldn't be read") });
  await pass(31 * SECOND);
  await pass();
  expect(await row(7)).toMatchObject({ word: 'PASS' });
});

it("another account's pull request alone in a run is judged, asks you by the hub's own question, and says what became of your yes", async () => {
  const theirs = fromSam();
  rounds = [async () => { await asksOfHead(theirs, 'S1'); return { ...NOTHING, held: [{ ...prOf(theirs), reason: "it couldn't be judged: the network is down", unread: true }] }; }, async () => ({ ...NOTHING, held: [await asksOfHead(theirs)] })];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: 'PR #100 from sam' });
  expect(await why(7)).toContain('the network is down');
  await pass(31 * SECOND);
  expect(await row(7)).toMatchObject({ word: 'needs you', waits_on: "you: PR #100 holds a commit of sam's. Let it land?" });
  await answer('done');
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(theirs), reason: 'the forge refused the merge' }] })];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: 'PR #100 from sam' });
  expect(await why(7)).toBe('the forge refused the merge');
});

it("an approved issue starts while another issue's earlier pull request is still being judged, and that one's row says what came of it", async () => {
  approval.issues = [7, 8];
  const theirs = fromSam();
  let judged!: (round: Round) => void;
  rounds = [() => new Promise((done) => { judged = done; })];
  start = (issue) => ({ status: 'refused', reason: `#${issue} was tried` });
  const passing = pass();
  await vi.waitFor(async () => expect(await row(8)).toMatchObject({ waits_on: expect.stringContaining('#8 was tried') }), 3 * SECOND);
  expect(tried()).toEqual(['#8']);
  judged({ ...NOTHING, held: [{ ...prOf(theirs), reason: 'FAIL: R1 FAIL' }] });
  await passing;
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: 'PR #100 from sam' });
  expect(await why(7)).toBe('FAIL: R1 FAIL');
});

it("a hub that closes while it starts an issue judges no other account's pull request after it", async () => {
  approval.issues = [7, 8];
  fromSam();
  rounds = [async () => NOTHING];
  start = () => { work.close(); return { status: 'refused', reason: 'the hub closes' }; };
  await pass();
  expect(tried()).toEqual(['#8']);
  expect(rounds).toHaveLength(1);
});

it("a race's best change that waits for your yes to its head stays its best, and lands on the yes", async () => {
  Object.assign(approval, { attempts: 1 });
  const seven = await attempt(7);
  opens(seven);
  scores = { 'claim:1': 9 };
  rounds = [
    async () => { await judge(seven, 'claim:1'); return { ...NOTHING, held: [{ ...prOf(seven), reason: 'its race is open' }] }; },
    async () => { await judge(seven, 'claim:1', 'BLOCKED'); return { ...NOTHING, held: [await asksOfHead(seven)] }; },
  ];
  await pass();
  await pass();
  expect(rounds).toEqual([]);
  expect(await row(7)).toMatchObject({ word: 'needs you', waits_on: "you: PR #100 holds a commit of sam's. Let it land?" });
  expect((await ends()).slice(1)).toEqual([]);
  await answer('done');
  rounds = [() => lands(seven)];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'PASS' });
});

it("a fork's branch named like an attempt's is no change of that attempt", async () => {
  const seven = await attempt(7);
  opens(seven);
  Object.assign(pulls[0]!, { login: 'sam', fork: 'sam/shop' });
  rounds = [() => lands(seven)];
  await pass();
  await pass();
  expect([rounds.length, await ends()]).toEqual([1, []]);
});

it('each open pull request of an issue is judged again once it moves, and yours lands though another account has one too', async () => {
  const theirs = fromSam();
  const mine = outside('mine');
  const moves = ({ branch }: Attempt): void => { git(shop, 'branch', '-f', branch, git(shop, 'commit-tree', 'main^{tree}', '-p', branch, '-m', 'Fix it')); };
  const failed = { ...prOf(mine), reason: 'FAIL: R1 FAIL' };
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(theirs), reason: 'FAIL: R1 FAIL' }, failed] })];
  await pass();
  expect(await row(7)).toMatchObject({ word: 'working', waits_on: 'PR #101 to land' });
  moves(theirs);
  rounds = [async () => ({ ...NOTHING, held: [await asksOfHead(theirs), failed] })];
  await pass(31 * SECOND);
  expect(await row(7)).toMatchObject({ word: 'needs you', waits_on: "you: PR #100 holds a commit of sam's. Let it land?" });
  moves(mine);
  rounds = [() => lands(mine)];
  await pass(31 * SECOND);
  await pass();
  expect(await row(7)).toMatchObject({ word: 'PASS' });
});

it('naming the account that changes wait for lands them in one round with no answer of yours, one you left waiting too', async () => {
  approval.issues = [7, 8];
  const [seven, eight] = [await attempt(7), await attempt(8)];
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [await asksOfHead(seven)] }), async () => ({ ...NOTHING, held: [await asksOfHead(eight)] })];
  await pass();
  opens(eight);
  await pass(31 * SECOND);
  await append('ask.defaulted', { answer: 'wait', plan_hash: null, decision: 'none' }, { subject: asked[1]! });
  await pass(31 * SECOND);
  expect(await rows()).toMatchObject([{ word: 'needs you' }, { word: 'queued', waits_on: 'you' }]);
  named = ['sam'];
  rounds = [async () => { await withdrawn(asked[0]!); return lands(seven, eight); }];
  await pass();
  expect(await rows()).toMatchObject([{ word: 'working', waits_on: 'PR #100 to land' }, { word: 'working', waits_on: 'PR #101 to land' }]);
  await pass();
  expect(await rows()).toMatchObject([{ word: 'PASS' }, { word: 'PASS' }]);
});

it('a question about a head that a landing leaves open keeps its attempt waiting, whatever that landing says of the change', async () => {
  const seven = await attempt(7);
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [await asksOfHead(seven)] })];
  await pass();
  named = ['kim'];
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(seven), reason: 'INCONCLUSIVE; sound: run:01 overran its deadline' }] })];
  await pass();
  expect(rounds).toEqual([]);
  expect(await row(7)).toMatchObject({ word: 'needs you', waits_on: "you: PR #100 holds a commit of sam's. Let it land?" });
  expect(await ends()).toMatchObject([{ cause: 'gave up its slot' }]);
});

it('an attempt whose question went with no answer is judged again before another one starts', async () => {
  const seven = await attempt(7);
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [await asksOfHead(seven)] })];
  await pass();
  await withdrawn(asked[0]!);
  rounds = [async () => ({ ...NOTHING, held: [{ ...prOf(seven), reason: 'FAIL: R1 FAIL' }] })];
  await pass();
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: 'PR #100 judged again' });
  await pass(31 * SECOND);
  await pass();
  expect((await ends()).slice(1)).toMatchObject([{ attempt: 1, cause: 'sent back past its rounds', verdict: 'FAIL: R1 FAIL' }]);
  expect(await row(7)).toMatchObject({ waits_on: expect.stringContaining('this test starts no other attempt') });
});

it("a race's best change lands once the account it waits for is named", async () => {
  Object.assign(approval, { attempts: 1 });
  const seven = await attempt(7);
  opens(seven);
  scores = { 'claim:1': 9 };
  rounds = [
    async () => { await judge(seven, 'claim:1'); return { ...NOTHING, held: [{ ...prOf(seven), reason: 'its race is open' }] }; },
    async () => { await judge(seven, 'claim:1', 'BLOCKED'); return { ...NOTHING, held: [await asksOfHead(seven)] }; },
  ];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'needs you' });
  named = ['sam'];
  rounds = [async () => { await withdrawn(asked[0]!); return lands(seven); }];
  await pass();
  await pass();
  expect(await row(7)).toMatchObject({ word: 'PASS' });
});

const pauses = (): Promise<void> => append('work.run', { ask: ASK, step: 'paused', scope: 'work #7 and #8' }, { subject: ASK });
const HOUR = 60 * MIN;

it('a run keeps the Mac awake from one attempt through its end to a refused start it tries again', async () => {
  const seven = await attempt(7);
  await pass();
  stopped.push(seven.run);
  await pass();
  await pass(MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'crashed or interrupted' }]);
  expect(prompts.length).toBeGreaterThan(0);
  expect(awake.length).toBeGreaterThan(0);
  expect(awake).not.toContain(false);
});

it("a run whose one attempt waits for your answer lets the Mac sleep", async () => {
  const seven = await attempt(7);
  await pass();
  expect(awake.at(-1)).toBe(true);
  opens(seven);
  rounds = [async () => ({ ...NOTHING, held: [untrusted(seven)] })];
  await pass(31 * SECOND);
  expect(await row(7)).toMatchObject({ word: 'needs you' });
  expect(awake.at(-1)).toBe(false);
});

it('a paused run keeps the Mac awake, and goes on looking, only until its running turn ends', async () => {
  const seven = await attempt(7);
  await pauses();
  expect(await pass()).toBe(true);
  expect(awake.at(-1)).toBe(true);
  stopped.push(seven.run);
  await pass(MIN);
  expect(await pass(MIN)).toBe(false);
  expect(prompts).toEqual([]);
  expect(awake.at(-1)).toBe(false);
});

it("a start refused because its run is over or paused doesn't keep the Mac awake", async () => {
  await pass();
  expect(awake.at(-1)).toBe(true);
  bound = 'end';
  await pass(10 * SECOND);
  expect(awake.at(-1)).toBe(false);
});

it.each([[4 * MIN, true], [3 * HOUR, false]])('a start that waits for a plan window %i ms away: awake %s', async (away, on) => {
  planFreeAt = now + 6 * SECOND + away;
  await pass();
  expect(awake.at(-1)).toBe(on);
});

it.each([[4 * MIN, true], [3 * HOUR, false]])('an attempt stopped by a spent plan window that resets %i ms away: awake %s', async (away, on) => {
  await turnEnds(await attempt(7), { cause: 'plan_window_spent', plan_resets: now + away });
  await pass();
  expect(await ends()).toEqual([]);
  expect(awake.at(-1)).toBe(on);
});

it.each([[4 * MIN, true], [HOUR, false]])('an attempt whose turn ended with nothing to push and a wake-up %i ms away: awake %s', async (away, on) => {
  const seven = await attempt(7);
  git(seven.worktree, 'reset', '-q', '--hard', 'main');
  await turnEnds(seven);
  await append('promise.set', { promise: ulid(now), quote: "I'll check back later", due: now + 6 * SECOND + away, times_set: 1, end: now + 24 * HOUR }, { session: seven.session, by: 'core' });
  await pass();
  expect(await ends()).toEqual([]);
  expect(awake.at(-1)).toBe(on);
});

it("a run whose one issue your session works lets the Mac sleep until it tries the start", async () => {
  working = [{ issue: 7, id: '3f2a9c1e-0000', agent: 'codex', line: ['3f2a9c1e-0000'] }];
  await pass();
  expect(await row(7)).toMatchObject({ waits_on: 'session 3f2a9c1e (codex)' });
  expect(awake.at(-1)).toBe(false);
  working = [];
  await pass();
  await pass();
  expect(prompts.length).toBeGreaterThan(0);
  expect(awake.at(-1)).toBe(true);
});

it('a run with a start to try keeps the Mac awake for 5 minutes of a forge that fails, and an attempt at work for as long as it works', async () => {
  await pass();
  whileRead = () => { throw Error('the network is down'); };
  await pass(4 * MIN);
  expect(awake.at(-1)).toBe(true);
  await pass(2 * MIN);
  expect(awake.at(-1)).toBe(false);
  await attempt(7);
  await pass(HOUR);
  expect(awake.at(-1)).toBe(true);
});

it('a landing the run tries again keeps the Mac awake, and a change that was judged and held does not', async () => {
  const mine = outside('mine');
  rounds = [() => Promise.reject(Error('the network is down')), async () => ({ ...NOTHING, held: [{ ...prOf(mine), reason: 'FAIL: R1 FAIL' }] })];
  await pass();
  expect(awake.at(-1)).toBe(true);
  expect(rounds).toHaveLength(1);
  await pass(31 * SECOND);
  expect(rounds, 'its change was judged again').toEqual([]);
  expect(awake.at(-1)).toBe(false);
});

const TRIED = { waits_on: expect.stringContaining('this test starts no other attempt') };

it("a race's best change holds the paths its issue plans until it lands", async () => {
  Object.assign(approval, { attempts: 2, issues: [7, 8] });
  planned = { 7: 'Planned paths: src/cart/**', 8: 'Planned paths: docs/a.md, src/cart/total.ts' };
  const both = [await attempt(7), await attempt(7, undefined, 2)];
  both.forEach(opens);
  scores = { 'claim:1': 9, 'claim:2': 4 };
  const open = async (): Promise<Round> => ({ ...NOTHING, held: both.map((a) => ({ ...prOf(a), reason: 'its race is open' })) });
  rounds = [async () => {
    await judge(both[0]!, 'claim:1');
    await judge(both[1]!, 'claim:2');
    return open();
  }, open];
  await pass();
  await pass();
  expect(await rows()).toMatchObject([{ word: 'working', waits_on: 'PR #101 to land' }, { word: 'queued', waits_on: '#7, which covers src/cart/total.ts' }]);
  await lands(both[1]!);
  await pass(31 * SECOND);
  await pass();
  expect(await rows()).toMatchObject([{ word: 'PASS' }, TRIED]);
});

it('your own pull request from before the run holds the paths its issue plans while it can land, and no longer once it is held', async () => {
  approval.issues = [7, 8];
  planned = { 7: 'Planned paths: src/cart/**', 8: 'Planned paths: src/cart/total.ts' };
  const mine = outside('mine');
  rounds = [() => Promise.reject(Error('the network is down')), async () => ({ ...NOTHING, held: [{ ...prOf(mine), reason: 'FAIL: R1 FAIL' }] })];
  await pass();
  expect(await row(8)).toMatchObject({ word: 'queued', waits_on: '#7, which covers src/cart/total.ts' });
  await pass(31 * SECOND);
  expect(await row(8)).toMatchObject(TRIED);
});

it("a Planned paths line that can't be read as globs holds nothing back, and its issue's row says so", async () => {
  approval.issues = [7, 8];
  planned = { 7: 'Planned paths: src/cart/**', 8: 'Planned paths: the cart and its tests' };
  await attempt(7);
  await pass();
  expect(await row(8)).toMatchObject({ ...TRIED, why: expect.stringContaining("its `Planned paths:` line can't be read as globs") });
});

it("a forge that won't say whose token it holds is asked again after 30 s, not on every pass", async () => {
  nameless = true;
  await attempt(7);
  const askedWho = (): number => reads.filter((path) => path === '/user').length;
  for (let k = 0; k < 4; k++) await pass();
  expect(askedWho()).toBe(1);
  await pass(31 * SECOND);
  expect(askedWho()).toBe(2);
});

const inCall = async (a: Attempt, command: string): Promise<void> => {
  await append('tool.before', { kind: 'shell', paths: [], command, call: 'toolu_1', late: false, matched: [] }, { v: 3, session: a.session });
  sessions.live.set(a.session, { word: now } as never);
};
const silentFor = async (spans: number[], share = 0): Promise<void> => {
  for (const span of spans) {
    const { reads } = processes;
    if (processes.spent !== undefined) processes.spent += share * span * MIN;
    await pass(span * MIN);
    if (stopped.length) return;
    await vi.waitFor(() => expect(processes.reads).toBe(reads + 1), { interval: 1 });
    await new Promise(setImmediate);
  }
};
const FIRST = 1 / 3, UNDER_30 = [5, 5, 5, 5, 5, 4], PAST_30 = [1, 1, 1];

it('an attempt silent for 30 minutes whose processes only draw a spinner ends as stalled, saying since when and which call was open', async () => {
  const seven = await attempt(7);
  await inCall(seven, 'curl http://127.0.0.1:9/never');
  await silentFor([FIRST, ...UNDER_30], 0.015);
  expect(await ends()).toEqual([]);
  await silentFor(PAST_30, 0.015);
  expect(stopped).toEqual([seven.run]);
  expect(await ends()).toEqual([{ issue: 7, attempt: 1, cause: 'stalled', verdict: expect.stringMatching(/^nothing moved since \d{4}-\d\d-\d\d \d\d:\d\d: .*with its shell call open: curl http:\/\/127\.0\.0\.1:9\/never$/) }]);
});

it('a silent attempt that computes goes on, its row saying since when, and ends 30 minutes after its processes stop too', async () => {
  await inCall(await attempt(7), 'npm test > out.txt');
  await silentFor([FIRST, 30, 30, 30, 30], 0.2);
  expect(stopped).toEqual([]);
  expect(await row(7)).toMatchObject({ word: 'working', waits_on: expect.stringMatching(/^a word from attempt 1, silent since \d{4}-\d\d-\d\d \d\d:\d\d, though its processes went on working$/) });
  await silentFor(UNDER_30);
  expect(stopped).toEqual([]);
  await silentFor(PAST_30);
  expect(stopped).toHaveLength(1);
});

it('a silent attempt that begins to compute in its last minute goes on', async () => {
  await inCall(await attempt(7), 'sleep 1740 && npm test > out.txt');
  await silentFor([FIRST, ...UNDER_30]);
  await silentFor([1], 0.5);
  await silentFor(PAST_30);
  expect(stopped).toEqual([]);
});

it("a silent attempt whose processes can't be read goes on, and its row says why until it is heard again", async () => {
  const seven = await attempt(7);
  await inCall(seven, 'sleep 9999');
  processes.spent = undefined;
  await silentFor([FIRST, 10, 10, 10, 10]);
  expect(stopped).toEqual([]);
  expect(await row(7)).toMatchObject({ word: 'working', waits_on: expect.stringContaining("its processes can't be read, so nothing is stopped") });
  sessions.live.set(seven.session, { word: now } as never);
  await pass();
  expect(await row(7)).toMatchObject({ word: 'working', waits_on: null });
});

it.each([
  ['your answer to its permission prompt', async (a: Attempt) => { await append('permission.request', { kind: 'tool', tool: 'Bash' }, { subject: `session:${a.session}`, session: a.session }); return () => append('tool.after', { kind: 'shell', paths: [], command: 'npm publish', call: 'toolu_1', outcome: 'ok' }, { v: 3, session: a.session }); }],
  ['your answer to a question it went on from', async (a: Attempt) => {
    await append('brief.drafted', { ...(JSON.parse(readFileSync(new URL('../../contracts/fixtures/brief.drafted@3/01.json', import.meta.url), 'utf8')) as { data: Obj }).data, ask: ASK }, { v: 3 });
    await append('ask.created', { ...askSources().find((row) => row.source === 'deep_ask.taste')!.fixture.ask as Obj, provisional: true, deadline: now + 1000 * MIN, key: '9'.repeat(64) }, { v: 6, session: a.session });
    const [{ id }] = (await record.raw(`SELECT id FROM events WHERE kind = 'ask.created' ORDER BY log_pos DESC LIMIT 1`)) as [{ id: string }];
    return () => append('ask.cancelled', { answer: 'cancel', plan_hash: null, decision: 'none' }, { subject: `ask:${id}` });
  }],
  ['its plan window', async () => { processes.windowSpent = true; return async () => { processes.windowSpent = false; }; }],
  ["a check of the hub's own", async (a: Attempt) => { sessions.live.set(a.session, { word: now, claim: 'claim:1' } as never); checking.add('claim:1'); return async () => { checking.clear(); }; }],
])('a silent attempt is not ended while it waits for %s, and has its 30 minutes from there', async (_, wait) => {
  const seven = await attempt(7);
  await inCall(seven, 'npm publish');
  const over = await wait(seven);
  await silentFor([FIRST, 15, 15, 15]);
  expect(stopped).toEqual([]);
  await over();
  await silentFor(UNDER_30);
  expect(stopped).toEqual([]);
  await silentFor(PAST_30);
  expect(stopped).toEqual([seven.run]);
});

it("time the machine slept is no silence of an attempt's", async () => {
  await inCall(await attempt(7), 'sleep 9999');
  await silentFor([FIRST, 5]);
  processes.slept = 8 * 60 * MIN;
  await silentFor([8 * 60, 5, 5, 5, 5, 4]);
  expect(stopped).toEqual([]);
  await silentFor(PAST_30);
  expect(stopped).toHaveLength(1);
});

it('an attempt whose turn ended waits for the wake-up it set, and ends once that is overdue with nothing changed', async () => {
  approval.issues = [7, 8];
  const both = [await attempt(7), await attempt(8)];
  for (const a of both) git(a.worktree, 'reset', '-q', '--hard', 'main');
  await turnEnds(both[0]!);
  await append('promise.set', { promise: ulid(now), quote: "I'll check back in an hour", due: now + 60 * MIN, times_set: 1, end: now + 24 * 60 * MIN }, { session: both[0]!.session, by: 'core' });
  await turnEnds(both[1]!, { loop: { state: 'looping', due: now + 60 * MIN } });
  await pass(31 * MIN);
  await pass(28 * MIN);
  expect(stopped).toEqual([]);
  await pass(3 * MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'stalled', verdict: 'its turn ended with nothing changed in its worktree' }, { issue: 8, cause: 'stalled' }]);
});

it('an attempt stopped by its spent plan window waits for the next one, and ends when nothing goes on after it', async () => {
  const seven = await attempt(7);
  git(seven.worktree, 'reset', '-q', '--hard', 'main');
  await turnEnds(seven, { outcome: 'failed', cause: 'plan_window_spent', owner: 'service', signature: 'sig:0123456789abcdef', plan_resets: now + 60 * MIN });
  await append('ask.created', { ...askSources().find((row) => row.source === 'stop.block')!.fixture.ask as Obj, proves: 'plan_window_spent@sig:0123456789abcdef', deadline: now + 1000 * MIN, key: '7'.repeat(64) }, { v: 6, session: seven.session, by: 'core' });
  await pass(31 * MIN);
  await pass(28 * MIN);
  expect(stopped).toEqual([]);
  await pass(12 * MIN);
  expect(await ends()).toMatchObject([{ issue: 7, cause: 'stalled' }]);
});

it('an issue your session works waits for it by name with nothing asked, its slot goes to the next one, and a pull request it opened is seen before any attempt', async () => {
  Object.assign(approval, { issues: [7, 8], at_once: 1 });
  let seven = await attempt(7);
  await append('work.attempt', { ask: ASK, step: 'ended', issue: 7, attempt: 1, run: seven.run, agent: 'claude-code', model: null, worktree: seven.worktree, branch: seven.branch, reason: 'first', cause: 'stalled', verdict: null, brief: null, score: null, claim: null }, { v: 3, subject: ASK });
  for (const n of [2, 3]) {
    seven = await attempt(7, seven, n);
    await step(seven, n, { step: 'ended', cause: 'stalled' });
  }
  working = [{ issue: 7, id: '3f2a9c1e-0000', agent: 'codex', line: ['3f2a9c1e-0000'] }];
  await pass();
  expect(await row(7)).toMatchObject({ word: 'queued', waits_on: 'session 3f2a9c1e (codex)' });
  expect(asked).toEqual([]);
  expect(prompts).toEqual([expect.stringContaining('#8')]);
  working = [];
  git(shop, 'branch', 'a/issue-7', seven.branch);
  pulls.push({ number: 100, of: { ...seven, branch: 'a/issue-7' } });
  await pass(2 * SECOND);
  expect(await row(7), 'the forge was read before the session ended').toMatchObject({ word: 'queued', waits_on: 'session 3f2a9c1e (codex)' });
  await pass();
  expect(await row(7)).toMatchObject({ word: 'working', waits_on: 'PR #100 to land' });
  expect(asked).toEqual([]);
  expect(prompts.filter((p) => p.includes('#7'))).toEqual([]);
});
