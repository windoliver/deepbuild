import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { askKey } from '../src/hub-shared.js';
import { IssueHolders } from '../src/issue-holders.js';
import { Siblings } from '../src/siblings.js';
import { ulid, type Draft, type HookMeta } from '../src/wire.js';

const RUN = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6W';
const OTHER = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6X';
const LINK = 'Fix the cart: https://github.com/maya/shop/issues/7';
const TASK = 'task:mayashop7';
const DAY = 86_400_000;
const PIN = { kind: 'evidence', ref: '0'.repeat(64) };

let dir: string;
let shop: string;
let record: RecordStore;
let siblings: Siblings;
let now: number;
let over: Set<string>;
let runs: Map<string, { run: string; ask: string }>;
let asked: string[];

const git = (...args: string[]) => execFileSync('git', ['-C', shop, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { stdio: 'pipe' });
const append = async (kind: string, data: object, o: { v?: number; subject?: string; session?: string; id?: string; writer?: 'core' | 'app' } = {}): Promise<void> => {
  await record.append({ writer: o.writer ?? (o.session ? 'hook' : 'core'), actor: 'you', scope: 'you', ...(o.session ? { session: o.session, agent: 'claude-code' } : {}) }, { v: o.v ?? 1, id: o.id ?? ulid(++now), kind, ts: now, ...(o.subject ? { subject: o.subject } : {}), data: data as never });
};
const tree = (branch: string): string => {
  const at = join(dir, branch.replace(/\W/g, '-'));
  git('worktree', 'add', '-q', '-b', branch, at);
  return at;
};
const hook = (map: Siblings, session: string, cwd: string, event: string, drafts: object[] = []): Promise<void> =>
  map.hook(drafts as Draft[], { id: ulid(++now), session, agent: 'claude-code', cwd, event } as HookMeta);
const starts = (session: string, cwd: string, thread = session): Promise<void> => append('session.start', { agent: 'claude-code', worktree: cwd, branch: null, thread }, { session });
const prompt = (text: string, tasks: string[]): object => ({ kind: 'user.ask', data: { msg: 0, text, tasks, from: 'person' } });
const fresh = (): Siblings => new Siblings({
  raw: (query, params) => record.raw(query, params), append: async () => undefined, wake: async () => false, acking: () => undefined, queue: (work) => void work(), now: () => now,
  ask: async (_session, _agent, _cwd, _source, ask) => { asked.push(String(ask.question)); return `ask:${asked.length}`; },
  over: (session) => over.has(session), leases: async () => [], background: () => false, leased: async () => undefined,
});
const on = async (map = siblings): Promise<string[]> => (await map.working(shop)).map((s) => `${s.id} #${s.issue}`);
const holders = (): IssueHolders => new IssueHolders({
  raw: (query, params) => record.raw(query, params), now: () => now, working: (folder) => siblings.working(folder), repoOf: async () => 'maya/shop', plant: undefined,
  starts: () => ({ live: (run: string) => !over.has(run), runOf: (session: string) => runs.get(session) }) as never,
});
const attempt = (ask: string, issue: number, run: string, step = 'started'): Promise<void> => append('work.attempt', {
  ask, step, issue, attempt: 1, run, agent: 'claude-code', model: null, worktree: '/w', branch: `deep/${issue}`, reason: 'first', cause: step === 'started' ? 'none' : 'PASS', verdict: null, brief: null, score: null, claim: null,
}, { v: 3, subject: ask });
const run = () => ({ ask: RUN, folder: shop, repo: 'maya/shop', set: new Set([7, 8, 9]) });

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-issue-holders-'));
  shop = join(dir, 'shop');
  mkdirSync(shop);
  now = Date.now();
  [over, runs, asked] = [new Set(), new Map(), []];
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', 'https://github.com/Maya/shop.git');
  git('commit', '-q', '--allow-empty', '-m', 'Start the shop');
  record = await openRecord({ path: join(dir, 'ledger.db'), now: () => now });
  siblings = fresh();
});
afterEach(async () => {
  siblings.stop();
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

it('a session is on the issue its branch names until it ends, goes a day unheard or its agent is gone', async () => {
  const seven = tree('a/issue-7');
  await hook(siblings, 'a', seven, 'SessionStart');
  await hook(siblings, 'b', tree('b/issue-8'), 'SessionStart');
  await hook(siblings, 'c', tree('c/issue-9'), 'SessionStart');
  expect(await on()).toEqual(['a #7', 'b #8', 'c #9']);
  await hook(siblings, 'a', seven, 'SessionEnd');
  over.add('b');
  expect(await on()).toEqual(['c #9']);
  now += DAY + 1;
  expect(await on()).toEqual([]);
});

it("a session is on an issue whose link opened a task it still has open, never on one another repo's link or its words alone name", async () => {
  const linked = tree('fix-totals');
  await hook(siblings, 'a', linked, 'UserPromptSubmit', [prompt(LINK, [TASK])]);
  await hook(siblings, 'b', tree('b'), 'UserPromptSubmit', [prompt('Fix the cart like issue 7, #7', ['session:b#0'])]);
  await hook(siblings, 'c', tree('c'), 'UserPromptSubmit', [prompt(LINK.replace('shop', 'site'), ['task:mayasite7'])]);
  await hook(siblings, 'd', tree('d'), 'UserPromptSubmit', [prompt(`What does ${LINK} ask for?`, [])]);
  expect(await on()).toEqual(['a #7']);
  expect(siblings.row('a')).toMatchObject({ branch: 'fix-totals', issue: 7 });
  await append('task.created', { task_ref: TASK, thread: 'a', owner: 'you', title: 'Cart' }, { session: 'a' });
  expect(await on()).toEqual(['a #7']);
  await append('task.withdrawn', {}, { subject: TASK, writer: 'app' });
  expect(await on()).toEqual([]);
});

it('a restart reads back the sessions that go on, never one that ended or whose agent is gone', async () => {
  const names = ['starts', 'ends', 'dies', 'resumes'];
  for (const [i, s] of names.entries()) await starts(s, tree(`${s}/issue-${i + 6}`));
  for (const s of ['ends', 'resumes']) await append('session.end', { reason: 'other' }, { v: 2, session: s });
  await append('session.gone', { pid: 7, start: 'Fri Dec 25 09:00:00 2026' }, { subject: 'session:dies', session: 'dies', writer: 'core' });
  await append('user.ask', { msg: 0, text: 'Go on', tasks: [], from: 'person' }, { v: 2, session: 'resumes' });
  const restarted = fresh();
  await restarted.restore();
  expect(await on(restarted)).toEqual(['starts #6', 'resumes #9']);
  restarted.stop();
});

it('a linked issue is read back after a restart, and stays with the session that continues its thread', async () => {
  const at = tree('fix-totals');
  await starts('a', at);
  await append('user.ask', { msg: 0, text: LINK, tasks: [TASK], from: 'person' }, { v: 2, session: 'a' });
  const restarted = fresh();
  await restarted.restore();
  expect(await on(restarted)).toEqual(['a #7']);
  await hook(restarted, 'a', at, 'SessionEnd');
  await hook(restarted, 'b', at, 'SessionStart');
  await starts('b', at, 'a');
  expect(await on(restarted)).toEqual(['b #7']);
  restarted.stop();
});

it('a branch and a link on one issue raise the one "keep which?" ask, and only your own "Keep both" frees the issue', async () => {
  const [seven, linked] = [tree('a/issue-7'), tree('fix-totals')];
  await hook(siblings, 'a', seven, 'SessionStart');
  await hook(siblings, 'b', linked, 'UserPromptSubmit', [prompt(LINK, [TASK])]);
  now += 6_000;
  await hook(siblings, 'a', seven, 'PreToolUse');
  await hook(siblings, 'b', linked, 'PreToolUse');
  expect(asked).toHaveLength(1);
  await hook(siblings, 'c', tree('c/issue-8'), 'SessionStart');
  const common = join(execFileSync('realpath', [shop], { encoding: 'utf8' }).trim(), '.git');
  const raised = async (issue: number): Promise<string> => {
    const id = ulid(++now);
    await append('ask.created', {
      kind: 'choice', question: `a and b both work on issue #${issue} in shop. Keep which?`, options: [{ id: 'keep-0', label: 'Keep a', decision: 'none' }, { id: 'keep-both', label: 'Keep both', decision: 'none' }],
      recommended: 'keep-both', default: 'keep-both', deadline: now + DAY, fallback: 'you', may_answer: 'verified_channel', owner: 'you', provisional: false, pinned_to: PIN, key: askKey('issue.twice', `issue.twice:${common}:${issue}`),
    }, { v: 6, id });
    return `ask:${id}`;
  };
  const [yours, nobodys] = [await raised(7), await raised(8)];
  expect(await on()).toEqual(['a #7', 'b #7', 'c #8']);
  await append('ask.defaulted', { answer: 'keep-both', plan_hash: null, decision: 'none' }, { subject: nobodys });
  expect(await on(), 'a default is not yours').toEqual(['a #7', 'b #7', 'c #8']);
  await append('ask.answered', { answer: 'keep-both', plan_hash: null, decision: 'none', via: 'card', verified: true, on: PIN, token: 'click', words: null, image: null }, { v: 4, subject: yours });
  expect(await on()).toEqual(['c #8']);
  const restarted = fresh();
  for (const [s, at] of [['a', seven], ['b', linked]] as const) await hook(restarted, s, at, 'UserPromptSubmit', s === 'b' ? [prompt(LINK, [TASK])] : []);
  now += 6_000;
  await hook(restarted, 'b', linked, 'PreToolUse');
  expect(asked, 'never asked again').toHaveLength(1);
  restarted.stop();
});

it("a run waits for your session and for another run's live attempt, and never for its own attempt's sessions", async () => {
  await hook(siblings, '3f2a9c1e-0000', tree('a/issue-7'), 'SessionStart');
  await hook(siblings, 'own', tree('deep/issue-8'), 'SessionStart');
  await starts('own', '/w');
  await starts('helper', '/w');
  await hook(siblings, 'helper', tree('helper/issue-8'), 'SessionStart');
  await append('session.child_started', { parent: 'session:own', child: 'session:helper', task_ref: null }, { session: 'helper' });
  runs.set('own', { run: 'run:own', ask: RUN });
  await attempt(RUN, 8, 'run:own');
  await attempt(OTHER, 9, 'run:other');
  await hook(siblings, 'theirs', tree('deep/issue-9'), 'SessionStart');
  runs.set('theirs', { run: 'run:other', ask: OTHER });
  const h = holders();
  await h.look(run());
  const waits = () => [7, 8, 9].map((n) => h.waits(RUN, n, now));
  expect(waits()).toEqual(['session 3f2a9c1e (claude-code)', undefined, `attempt 1 of the work run ${OTHER}`]);
  await attempt(OTHER, 9, 'run:other', 'ended');
  over.add('theirs');
  now += 1;
  await h.look(run());
  expect(waits()).toEqual(['session 3f2a9c1e (claude-code)', undefined, undefined]);
});

it('an issue whose session ended stays held until the forge is read after it, so its pull request is seen first', async () => {
  const seven = tree('a/issue-7');
  await hook(siblings, 'a', seven, 'SessionStart');
  const h = holders();
  await h.look(run());
  const read = now;
  expect(h.unread(RUN, read)).toBe(false);
  await hook(siblings, 'a', seven, 'SessionEnd');
  await h.look(run());
  expect(h.unread(RUN, read)).toBe(true);
  expect(h.waits(RUN, 7, read)).toBe('session a (claude-code)');
  expect(h.waits(RUN, 7, now)).toBeUndefined();
  expect(h.unread(RUN, read)).toBe(false);
});
