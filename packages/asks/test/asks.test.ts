// The asks core's rules that #318's scope and "Done when" add beyond its acceptance suite: a provisional
// choice offered again when a change touches what it decided, an ask whose attempt was replaced closing as
// moot, a repeated question joining its open record, and no agent's event closing an ask.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import type { JsonValue } from '@deepbuild/contracts';
import { openRecord, RecordError, testStorage, type Connection, type Event, type RecordStore } from '@deepbuild/record';
import { openAsks, type Asks, type Delivery } from '../src/index.js';
import { id } from './ids.js';

type Obj = { [key: string]: JsonValue };
const T0 = Date.UTC(2026, 9, 20, 12, 0, 0);
const HOUR = 3_600_000;
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const who = { actor: 'you', scope: 'you' };
const hook = (session: string): Connection => ({ writer: 'hook', ...who, session });
const agent = (session: string): Connection => ({ writer: `mcp:${session}`, ...who, session });
const card: Connection = { writer: 'app', ...who };

const taste = (subject: string, over: Obj = {}): Obj => ({
  kind: 'taste', may_answer: 'verified_channel', question: `Which ${subject}?`,
  options: [{ id: 'blue', label: 'Blue', decision: 'none' }, { id: 'green', label: 'Green', decision: 'none' }],
  recommended: 'blue', deadline: T0 + 72 * HOUR, fallback: 'you', default: 'blue', provisional: false, owner: 'you',
  key: sha(`taste:${subject}`), pinned_to: { kind: 'evidence', ref: sha(subject) }, ...over,
});
const choice = (subject: string, over: Obj = {}): Obj => ({
  ...taste(subject), kind: 'choice', question: `Keep ${subject} on SQLite?`,
  options: [{ id: 'sqlite', label: 'SQLite', decision: 'none' }, { id: 'files', label: 'Plain files', decision: 'none' }],
  recommended: 'sqlite', default: 'sqlite', key: sha(`choice:${subject}`), ...over,
});

let dir: string;
let now: number;
let record: RecordStore;
let asks: Asks;
let deliveries: Delivery[];
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-asks-'));
  now = T0;
  record = await openRecord({ path: join(dir, 'record.db'), now: () => now });
  deliveries = [];
  asks = await openAsks({ record, now: () => now, deliver: (d) => { deliveries.push(d); } });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

const append = (connection: Connection, kind: string, data: JsonValue, subject?: string) =>
  record.append(connection, { v: 1, id: id(now), kind, ts: now, data, ...(subject ? { subject } : {}) });
const start = (session: string, thread: string, worktree = join(dir, 'none')) =>
  append(hook(session), 'session.start', { agent: 'claude-code', worktree, branch: 'main', thread });
const events = async (kind: string): Promise<Event[]> => (await record.read({ after: 0, limit: 10_000 })).filter((e) => e.kind === kind);
const outcome = async (handle: string): Promise<unknown> => (await record.table('asks')).rows.find((r) => r.id === handle.slice(4))?.outcome;
const shown = async (): Promise<string[]> => (await asks.needsYou()).map((c) => c.ask);

function repo(): { path: string; commit(file: string, text: string): string } {
  const path = join(dir, 'repo');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: path, encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', path]);
  return {
    path,
    commit(file, text) {
      mkdirSync(dirname(join(path, file)), { recursive: true });
      writeFileSync(join(path, file), `${text}\n`);
      git('add', '-A');
      git('commit', '-q', '-m', `change ${file}`);
      return git('rev-parse', 'HEAD');
    },
  };
}

describe('a provisional choice whose decided files a change touches', () => {
  for (const touched of [true, false]) {
    it(touched ? 'is offered again, pinned to the new commit' : 'is not offered again when the change leaves its files alone', async () => {
      const git = repo();
      git.commit('src/a.ts', 'export const a = 1;');
      const pin = git.commit('src/store.ts', 'export const store = "sqlite";');
      await start('S1', 'T1', git.path);
      const first = await asks.raise(agent('S1'), 'deep_ask.choice', choice('store', { provisional: true, pinned_to: { kind: 'commit', ref: pin } }));
      // The agent goes on with SQLite: what it edits under the provisional choice is what the choice decided.
      await append(hook('S1'), 'tool.after', { kind: 'edit', paths: [join(git.path, 'src/store.ts')], command: null });
      const moved = git.commit(touched ? 'src/store.ts' : 'src/a.ts', 'export const changed = true;');
      now += HOUR;
      await asks.tick();
      const created = await events('ask.created');
      const superseded = (await events('ask.superseded')).filter((e) => e.subject === first);
      if (!touched) {
        expect([created.length, superseded.length, await outcome(first)]).toEqual([1, 0, 'unanswered']);
        return;
      }
      expect(created, 'the choice is offered again').toHaveLength(2);
      const again = created[1]!;
      expect((again.data as Obj).pinned_to).toEqual({ kind: 'commit', ref: moved });
      expect((again.data as Obj).provisional).toBe(true);
      expect(superseded.map((e) => (e.data as Obj).by)).toEqual([`ask:${again.id}`]);
      expect(await shown()).toEqual([`ask:${again.id}`]);
    });
  }
});

describe('an ask whose attempt was replaced', () => {
  for (const replaced of [true, false]) {
    it(replaced ? 'closes as moot, naming the attempt that replaced it' : 'stays open when another task gets a new attempt', async () => {
      const task = 'task:01K74FX2B4D6F8H0K2M4P6R8T0';
      const commit = '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46';
      await start('S1', 'T1');
      await start('S2', 'T2');
      await append(hook('S1'), 'claim.made', { task_ref: task, attempt: 1, commit, scope: 'task' });
      const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
      await append(hook('S2'), 'claim.made', { task_ref: replaced ? task : 'task:01K74FX2B4D6F8H0K2M4P6R8T1', attempt: 2, commit, scope: 'task' });
      await asks.tick();
      const moot = (await events('ask.moot')).filter((e) => e.subject === handle).map((e) => e.data);
      expect(moot).toEqual(replaced ? [{ because: 'attempt_replaced', session: 'session:S2' }] : []);
      expect(await outcome(handle)).toBe(replaced ? 'moot' : 'unanswered');
    });
  }

  it("stays open when a landing judges that attempt's change, whose claim no session made", async () => {
    const claim = (session: string, attempt: number) => append(hook(session), 'claim.made', { task_ref: 'task:7', attempt, commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', scope: 'task' });
    await start('S1', 'T1');
    await claim('S1', 1);
    const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    await claim('landacmeshopx7x1', 2);
    await asks.tick();
    expect(await outcome(handle)).toBe('unanswered');
    await start('S2', 'T2');
    await claim('S2', 3);
    await asks.tick();
    expect(await outcome(handle), 'the next attempt does replace it').toBe('moot');
  });

  it.each([['another repo', 'docs5b1c2d3e', 'unanswered'], ['another worktree of its repo', 'shop1a2b3c4d', 'moot']])('by one at a task of the same name in %s (%s) is %s', async (_, project, left) => {
    const at = (session: string, of: string): Connection => ({ ...hook(session), project: of });
    const begin = (session: string, of: string) => append(at(session, of), 'session.start', { agent: 'claude-code', worktree: join(dir, session), branch: 'main', thread: `T${session}` });
    const claim = (session: string, of: string, attempt: number) => append(at(session, of), 'claim.made', { task_ref: 'task:12', attempt, commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', scope: 'task' });
    await begin('S1', 'shop1a2b3c4d');
    await begin('S2', project);
    await claim('S1', 'shop1a2b3c4d', 1);
    const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    await claim('S2', project, 2);
    await asks.tick();
    expect(await outcome(handle)).toBe(left);
  });
});

describe('a repeated question', () => {
  it('joins the open ask with its kind, normalized question and pin in its thread: one record', async () => {
    await start('S1', 'T1');
    await start('S2', 'T1'); // the same thread under a rotated ID
    const first = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    const again = await asks.raise(agent('S2'), 'deep_ask.taste', taste('header', { question: '  which   HEADER?? ' }));
    expect(again).toBe(first);
    expect(await events('ask.created')).toHaveLength(1);
    expect(await shown()).toEqual([first]);
  });
  it('is a new record, superseding the old, once what it shows changed', async () => {
    await start('S1', 'T1');
    const first = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    const changed = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header', { pinned_to: { kind: 'evidence', ref: sha('header v2') } }));
    expect(changed).not.toBe(first);
    expect(await outcome(first)).toBe('superseded');
  });
});

describe('no agent closes an ask', () => {
  for (const kind of ['ask.cancelled', 'ask.escalated', 'ask.superseded', 'ask.moot']) {
    for (const writer of [hook, agent]) {
      it(`${kind} from ${writer('S1').writer} leaves it open in Needs you and in the asks table`, async () => {
        await start('S1', 'T1');
        const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
        const data: Record<string, Obj> = {
          'ask.cancelled': { answer: 'never mind', plan_hash: null, decision: 'none' },
          'ask.escalated': { answer: 'up', plan_hash: null, decision: 'none' },
          'ask.superseded': { by: handle },
          'ask.moot': { because: 'attempt_replaced', session: 'session:S1' },
        };
        // The record may refuse the agent's event outright; if it takes it, the ask stays open.
        await append(writer('S1'), kind, data[kind]!, handle).catch((error: unknown) => expect(error).toBeInstanceOf(RecordError));
        await asks.tick();
        expect(await shown()).toEqual([handle]);
        expect(await outcome(handle)).toBe('unanswered');
        // Your answer still closes it.
        await asks.answer(card, handle, { option: 'green' });
        expect(await outcome(handle)).toBe('answered');
      });
    }
  }
});

describe('a taste call that dropped near copies (#394)', () => {
  it('names each dropped copy only beside an option it still offers', async () => {
    await start('S1', 'T1');
    const copy = { option: 'teal', same_as: 'blue' };
    const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header', { dropped: [copy] }));
    expect((await events('ask.created')).find((e) => e.id === handle.slice(4))?.data).toMatchObject({ dropped: [copy] });
    for (const wrong of [{ option: 'green', same_as: 'blue' }, { option: 'teal', same_as: 'red' }]) {
      await expect(asks.raise(agent('S1'), 'deep_ask.taste', taste('footer', { dropped: [wrong] }))).rejects.toMatchObject({ option: wrong.option });
    }
    expect((await events('ask.created')).length).toBe(1);
  });
});

describe('an option ID no command line carries (#2563)', () => {
  it('is refused when the ask is raised, naming the ID and why; a control character, a space or a leading - is not', async () => {
    await start('S1', 'T1');
    const holding = (subject: string, id: string): Obj => choice(subject, { options: [{ id, label: 'Odd', decision: 'none' }, { id: 'files', label: 'Plain files', decision: 'none' }], recommended: 'files', default: 'files' });
    for (const id of ['a\0b', '\0']) {
      await expect(asks.raise(agent('S1'), 'deep_ask.choice', holding(`refused ${id.length}`, id))).rejects.toThrow(`option ${JSON.stringify(id)} holds a NUL, which no command line carries`);
    }
    for (const id of ['esc\u001bkey', '-fast', 'two words', 'a, b', '😀']) await asks.raise(agent('S1'), 'deep_ask.choice', holding(`kept ${id.charCodeAt(0)}`, id));
    expect((await events('ask.created')).length).toBe(5);
  });
});

describe('a block someone else owns (#320)', () => {
  const block = (subject: string, over: Obj = {}): Obj => ({
    kind: 'unblock', may_answer: 'verified_channel', question: `Renew ${subject}?`,
    options: [{ id: 'done', label: 'I did it', decision: 'none' }, { id: 'wait', label: 'Leave it blocked', decision: 'none' }],
    recommended: 'done', deadline: T0 + 48 * HOUR, fallback: 'you', default: 'wait', provisional: false, owner: 'sam',
    key: sha(`unblock:${subject}`), pinned_to: { kind: 'evidence', ref: sha(subject) },
    steps: [`Renew ${subject}`], where: 'the staging console', why: 'the release job needs it', unblocks: ['task:01K74FX2B4D6F8H0K2M4P6R8T0'], proves: `${subject}.check`,
    ...over,
  });
  const requestOf = async (handle: string) => (await asks.inbox()).find((r) => r.request?.block === handle);

  it("is never a person's own task: one raised for you in bob's session is bob's, and drafts no request (#1337)", async () => {
    await start('S1', 'T1');
    const bob: Connection = { writer: 'mcp:S1', actor: 'bob', scope: 'person:bob', session: 'S1' };
    const handle = await asks.raise(bob, 'deep_ask.unblock', block('db-credentials', { owner: 'you' }));
    expect((await events('ask.created')).find((e) => e.id === handle.slice(4))?.data).toMatchObject({ owner: 'bob' });
    expect(await requestOf(handle), 'a request drafted to someone else for bob\'s own task').toBeUndefined();
  });

  it('stays BLOCKED at its deadline, by the default its raiser named, though it never showed to you', async () => {
    await start('S1', 'T1');
    const handle = await asks.raise(agent('S1'), 'deep_ask.unblock', block('db-credentials'));
    now = T0 + 48 * HOUR;
    await asks.tick();
    expect((await events('ask.defaulted')).filter((e) => e.subject === handle).map((e) => (e.data as Obj).answer)).toEqual(['wait']);
    expect(deliveries.filter((d) => d.ask === handle)).toMatchObject([{ option: 'wait', decision: 'none' }]);
  });

  it('takes its request with it when its check passes', async () => {
    await start('S1', 'T1');
    const handle = await asks.raise(agent('S1'), 'deep_ask.unblock', block('db-credentials'));
    const request = (await requestOf(handle))!.ask;
    const claim = 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H';
    await record.append({ writer: 'core', ...who, session: 'S1' }, { v: 1, id: id(now), kind: 'verdict.made', subject: claim, ts: now, data: {
      outcome: 'PASS', verdict: 'verdict:01K74G4B6D8F0H2K4M6P8R0T2V', claim, reasons: [], smallest: null, points_to: null, commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46',
      requirements: [{ req: 'req:01K74G0A1B2C3D4E5F6G7H8J9K#R1', outcome: 'PASS', check: 'db-credentials.check', depth: 'unit', oracle: 'code', runs: { clean: 1, needed: 1, counted: ['run:01K74G3A5C7E9G1J3M5P7R9T1V'] }, smallest: null, points_to: null, evidence: [], proof: 'test_run' }],
      key: { commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', doc_revisions: [], check_digests: [], state_digests: [], environment: 'node-24.22.0/darwin-arm64', tools: [] },
    } });
    await asks.tick();
    expect(await outcome(handle)).toBe('moot');
    expect(await outcome(request)).toBe('moot');
    expect(await shown()).toEqual([]);
  });

  it('asked again on the same subject: the newer request supersedes the older, so you see one', async () => {
    await start('S1', 'T1');
    const older = await asks.raise(agent('S1'), 'deep_ask.unblock', block('db-credentials'));
    const first = (await requestOf(older))!.ask;
    now += HOUR;
    const newer = await asks.raise(agent('S1'), 'deep_ask.unblock', block('db-credentials', { question: 'Renew the staging credentials, again?', pinned_to: { kind: 'evidence', ref: sha('v2') } }));
    const second = (await requestOf(newer))!.ask;
    expect(await outcome(first)).toBe('superseded');
    expect(await shown()).toEqual([second]);
  });

  it("isn't one of your asks, so raising it folds nothing into an exception", async () => {
    await start('S1', 'T1');
    for (const subject of ['a', 'b', 'c', 'd']) await asks.raise(agent('S1'), 'deep_ask.taste', taste(subject));
    await asks.raise(agent('S1'), 'deep_ask.unblock', block('db-credentials'));
    await asks.raise(agent('S1'), 'deep_ask.unblock', block('fixtures-bucket'));
    // Four of yours and two drafted requests: no exception yet, and all six show.
    expect((await asks.inbox()).filter((r) => r.kind === 'exception')).toEqual([]);
    expect(await shown()).toHaveLength(6);
  });
});

describe('a task nobody did', () => {
  it('stays blocked at its deadline: its card says so before then, and the agent never hears that you did it', async () => {
    await start('S1', 'T1');
    const handle = await asks.raise(agent('S1'), 'deep_ask.unblock', {
      kind: 'unblock', may_answer: 'verified_channel', question: 'Sign in to GitHub in your own terminal?',
      options: [{ id: 'done', label: 'I did it', decision: 'none' }], recommended: 'done', deadline: T0 + 48 * HOUR, fallback: 'you', default: 'done',
      provisional: false, owner: 'you', key: sha('unblock:gh'), pinned_to: { kind: 'evidence', ref: sha('gh') },
      steps: ['Run gh auth login'], where: 'your terminal', why: 'the push needs a token', unblocks: ['session:S1'], proves: 'auth.unit',
    });
    const raised = (await events('ask.created'))[0]!.data as { options: { id: string; label: string }[]; default: string };
    expect(raised.options.map((o) => o.label)).toEqual(['I did it', 'Leave it blocked', 'The agent can do it']);
    expect(raised.options.find((o) => o.id === raised.default)?.label).toBe('Leave it blocked');
    expect(await shown()).toEqual([handle]);
    now = T0 + 48 * HOUR;
    await asks.tick();
    expect((await events('ask.defaulted')).map((e) => (e.data as Obj).answer)).toEqual(['wait']);
    expect(deliveries.filter((d) => d.ask === handle)).toMatchObject([{ option: 'wait', decision: 'none' }]);
  });
});

describe('a task you did', () => {
  const step = (question: string, over: Obj = {}): Obj => ({
    kind: 'unblock', may_answer: 'verified_channel', question, options: [{ id: 'done', label: 'I did it', decision: 'none' }], recommended: 'done', deadline: T0 + 48 * HOUR, fallback: 'you', default: 'wait',
    provisional: false, owner: 'you', key: sha('unblock:one step'), pinned_to: { kind: 'evidence', ref: sha(question) },
    steps: [question], where: 'your terminal', why: 'the agent stopped on it', unblocks: ['session:S1'], proves: 'auth.unit', ...over,
  });

  it('answers that step alone: the next one is shown to you, and the agent is never told you did it', async () => {
    await start('S1', 'T1');
    const first = await asks.raise(agent('S1'), 'question.unblock', step('Plug the test phone into this Mac'));
    expect((await asks.needsYou()).map((c) => c.saves), 'its card offers to save nothing').toEqual([null]);
    await asks.answer(card, first, { option: 'done' });
    const saved = (await events('decision.created')).map((e) => `decision:${e.id}`);
    const off = asks.registerResolver('test/resolver', () => (saved[0] ? { answer: 'done', because: saved[0] } : undefined));
    try {
      const second = await asks.raise(agent('S1'), 'question.unblock', step('Approve the release on the store page'));
      await asks.tick();
      expect(await shown(), 'the second step is shown').toEqual([second]);
      expect(deliveries.map((d) => [d.ask, d.option]), 'the agent hears of the first alone').toEqual([[first, 'done']]);
    } finally {
      off();
    }
  });

  it('is offered back to the agent only where one asked', async () => {
    await start('S1', 'T1');
    await asks.raise(agent('S1'), 'question.unblock', step('Plug the test phone into this Mac'));
    await asks.raise({ writer: 'core', ...who }, 'doctor.item', step('Open the login service in System Settings', { key: sha('unblock:service') }));
    expect((await events('ask.created')).map((e) => ((e.data as Obj).options as { id: string }[]).map((o) => o.id))).toEqual([['done', 'wait', 'agent'], ['done', 'wait']]);
  });
});

describe('asks DeepBuild raises itself', () => {
  it('are each shown, and never held behind a session that keeps asking', async () => {
    const own: Connection = { writer: 'core', ...who };
    const handles = [];
    for (let i = 0; i < 6; i++) handles.push(await asks.raise(own, 'wiki.merge', choice(`repo ${i}`, { kind: 'exception', may_answer: 'trusted_path' })));
    await asks.tick();
    expect(await shown()).toEqual(handles);
  });
});

describe('#349 resolvers are consulted outside the core\'s lock', () => {
  it('a resolver that reads the core while it answers doesn\'t deadlock raise: the ask is raised, and its refusals read empty', async () => {
    let read: unknown;
    asks.registerResolver('reader', async (a) => { read = await asks.refusals(a.ask); return undefined; });
    const raised = asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    // deadline: a raise the resolver deadlocks never returns
    const timer = new Promise<'stuck'>((resolve) => setTimeout(() => resolve('stuck'), 3_000));
    const handle = await Promise.race([raised, timer]);
    expect(handle, 'raise returned while the resolver read the core').toMatch(/^ask:/);
    expect(read).toEqual([]);
    expect(await asks.refusals(handle as string)).toEqual([]);
  });
});

// The resolver gate (#349) against what main writes beside it: #667's overrule, and the decisions the hub saves from
// your inbox answer, whose scope names the ask's project and strips the session ID to letters and digits.
describe('the resolver gate reads every decision the record holds, however it was written', () => {
  const core: Connection = { writer: 'core', ...who };
  const letters = (s: string): string => s.replace(/[^0-9A-Za-z]/g, '');
  const appendAs = (connection: Connection, eventId: string, kind: string, data: JsonValue, subject?: string) =>
    record.append(connection, { v: 1, id: eventId, kind, ts: now, data, ...(subject ? { subject } : {}) });

  it('a decision you overruled covers nothing: a resolver naming it is refused naming it, nothing is applied, and it can\'t be revoked again', async () => {
    await start('S1', 'T1');
    await start('S2', 'T2');
    const first = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    await asks.answer(card, first, { option: 'green' });
    const decision = await asks.saveDecision(card, first, 'all');
    await append(core, 'decision.overruled', { decision }, decision);
    const off = asks.registerResolver('test/resolver', () => ({ answer: 'green', because: decision }));
    try {
      const again = await asks.raise(agent('S2'), 'deep_ask.taste', taste('header'));
      expect((await events('decision.applied')).map((e) => e.data)).toEqual([]);
      expect(await asks.refusals(again)).toMatchObject([{ ask: again, resolver: 'test/resolver', decision, reason: expect.stringContaining(decision) }]);
      expect(await outcome(again)).toBe('unanswered');
      await expect(asks.revokeDecision(card, decision)).rejects.toThrow(/already revoked/);
    } finally {
      off();
    }
  });

  it('a decision the hub saved as repo:<the ask\'s project> covers an ask of a session in that project', async () => {
    const session = 'claude-0001-abcd';
    await append({ ...hook(session), project: 'shop' }, 'session.start', { agent: 'claude-code', worktree: join(dir, 'shop'), branch: 'main', thread: 'T1' });
    const decisionId = id(now);
    await appendAs({ ...core, session, project: 'shop' }, decisionId, 'decision.created', { key: sha('taste:header'), scope: 'repo:shop', answer: 'green', ask: `ask:${id(now)}` });
    const decision = `decision:${decisionId}`;
    const off = asks.registerResolver('test/resolver', () => ({ answer: 'green', because: decision }));
    try {
      const handle = await asks.raise({ ...agent(session), project: 'shop' }, 'deep_ask.taste', taste('header'));
      expect(await asks.refusals(handle)).toEqual([]);
      expect((await events('decision.applied')).map((e) => e.data)).toEqual([{ decision, ask: handle }]);
      expect(await outcome(handle)).toBe('decided_for_you');
    } finally {
      off();
    }
  });

  it('a decision the hub saved as session:<the session\'s letters and digits> covers that session\'s asks', async () => {
    const session = 'claude-0002-abcd';
    await start(session, 'T1');
    const decisionId = id(now);
    await appendAs({ ...core, session }, decisionId, 'decision.created', { key: sha('choice:store'), scope: `session:${letters(session)}`, answer: 'files', ask: `ask:${id(now)}` });
    const decision = `decision:${decisionId}`;
    const off = asks.registerResolver('test/resolver', () => ({ answer: 'files', because: decision }));
    try {
      const handle = await asks.raise(agent(session), 'deep_ask.choice', choice('store'));
      expect(await asks.refusals(handle)).toEqual([]);
      expect((await events('decision.applied')).map((e) => e.data)).toEqual([{ decision, ask: handle }]);
      const other = await asks.raise(agent('S9'), 'deep_ask.choice', choice('store'));
      expect(await asks.refusals(other)).toMatchObject([{ decision, reason: expect.stringContaining('cover') }]);
    } finally {
      off();
    }
  });

  it('forgets an ended session once 64 newer ones ended, but never one with an ask open (#824)', async () => {
    await start('SOPEN', 'TOPEN');
    await start('SDONE', 'TDONE');
    const open = await asks.raise(agent('SOPEN'), 'deep_ask.taste', taste('open'));
    const done = await asks.raise(agent('SDONE'), 'deep_ask.taste', taste('done'));
    await asks.answer(card, done, { option: 'green' });
    await append(hook('SOPEN'), 'session.end', { reason: 'other' });
    await append(hook('SDONE'), 'session.end', { reason: 'other' });
    const rows = async (): Promise<string[]> => (await asks.inbox()).map((row) => row.ask);
    expect(await rows()).toEqual([open, done]);
    await start('SLIVE', 'TLIVE');
    const live = await asks.raise(agent('SLIVE'), 'deep_ask.taste', taste('live'));
    await asks.answer(card, live, { option: 'green' });
    await append({ ...hook('SLIVE'), verified: false }, 'session.end', { reason: 'other' });
    for (let i = 0; i < 64; i++) {
      await start(`E${i}`, `E${i}`);
      await append(hook(`E${i}`), 'session.end', { reason: 'other' });
    }
    expect(await rows(), 'an unverified end ends nothing').toEqual([open, live]);
    await expect(asks.card(done)).rejects.toThrow('is no ask');
    expect(await outcome(done)).toBe('answered');
    await asks.answer(card, open, { option: 'blue' });
    expect(await outcome(open)).toBe('answered');
  });

  it('forgets a session whose process went with no SessionEnd as an ended one, but not one that hooks again (#1866)', async () => {
    const died = (session: string) => append({ ...core, session }, 'session.gone', { pid: 4242, start: 'Mon Nov  2 23:00:00 2026' }, `session:${letters(session)}`);
    const asked = async (session: string): Promise<string> => {
      await start(session, `T${session}`);
      const ask = await asks.raise(agent(session), 'deep_ask.taste', taste(session.toLowerCase()));
      await asks.answer(card, ask, { option: 'green' });
      await died(session);
      return ask;
    };
    const [gone, back] = [await asked('SGONE'), await asked('SBACK')];
    await append(hook('SBACK'), 'tool.before', { kind: 'read', paths: ['src/a.ts'], command: null });
    for (let i = 0; i < 64; i++) {
      await start(`E${i}`, `E${i}`);
      await died(`E${i}`);
    }
    expect((await asks.inbox()).map((row) => row.ask)).toEqual([back]);
    await expect(asks.card(gone)).rejects.toThrow('is no ask');
    expect(await outcome(gone), "the record's answer stands").toBe('answered');
  });

  it('closes a gone session\'s ask as unanswerable once the last live session of its thread ends, even by a SessionEnd (#1584)', async () => {
    await start('SGONE', 'TBOTH');
    await start('SLIVE', 'TBOTH');
    const gone = await asks.raise(agent('SGONE'), 'deep_ask.taste', taste('gone'));
    const own = await asks.raise(agent('SLIVE'), 'deep_ask.taste', taste('own'));
    await append({ ...core, session: 'SGONE' }, 'session.gone', { pid: 4242, start: 'Mon Nov  2 23:00:00 2026' }, `session:${letters('SGONE')}`);
    await asks.tick();
    expect(await outcome(gone), 'a live session of its thread can still take it').toBe('unanswered');
    await append(hook('SLIVE'), 'session.end', { reason: 'other' });
    await asks.tick();
    expect(await outcome(gone)).toBe('unanswerable');
    expect(await outcome(own), 'a SessionEnd alone leaves its own ask as it was').toBe('unanswered');
    await expect(asks.answer(card, gone, { option: 'green' })).rejects.toThrow(/session SGONE ended at \d{4}-\d\d-\d\d \d\d:\d\d, so/);
  });

  it("keeps a work run's question open when its attempt is stopped to wait for the answer", async () => {
    const [run, approval] = [`run:${id(now)}`, `ask:${id(now)}`];
    await append(core, 'work.run', { ask: approval, step: 'asked', scope: 'work #41 with Codex' }, approval);
    await append(core, 'start.started', {
      run, ask: approval, repo: dir, issue: 41, agent: 'codex', version: '0.170.0', home: dir, mode: 'default', worktree: dir, branch: 'deep/41', base: '0'.repeat(40),
      sandbox: { sandboxed: true, walls: { writes: true, credentials: true, network: true } },
    }, run);
    for (const session of ['SWORK', 'SALONE']) await start(session, `T${session}`);
    await append(core, 'start.session', { run, session: 'SWORK', agent: 'codex' }, run);
    const [inRun, alone] = [await asks.raise(agent('SWORK'), 'deep_ask.taste', taste('button')), await asks.raise(agent('SALONE'), 'deep_ask.taste', taste('banner'))];
    for (const session of ['SWORK', 'SALONE']) await append({ ...core, session }, 'session.gone', { pid: 4242, start: 'Mon Nov  2 23:00:00 2026' }, `session:${letters(session)}`);
    await asks.tick();
    expect(await outcome(alone), 'nobody is left to take it').toBe('unanswerable');
    expect(await outcome(inRun)).toBe('unanswered');
    await asks.answer(card, inRun, { option: 'green' });
    expect(await outcome(inRun)).toBe('answered');
  });

  it('opened on a record, reads no step of a session that ended with nothing open past the 64 newest, and holds the same asks (#3545)', async () => {
    await start('SOPEN', 'TOPEN');
    const open = await asks.raise(agent('SOPEN'), 'deep_ask.taste', taste('open'));
    await append(hook('SOPEN'), 'session.end', { reason: 'other' });
    await start('SLIVE', 'TLIVE');
    const live = await asks.raise(agent('SLIVE'), 'deep_ask.choice', choice('store', { provisional: true }));
    for (let i = 0; i < 70; i++) {
      await start(`E${i}`, `E${i}`);
      await append(hook(`E${i}`), 'tool.before', { kind: 'edit', paths: ['src/a.ts'], command: null });
      await append(hook(`E${i}`), 'session.end', { reason: 'other' });
    }
    await append(hook('SLIVE'), 'tool.after', { kind: 'edit', paths: ['src/b.ts'], command: null });
    const held = await asks.inbox();
    const read: Event[] = [];
    const counted: RecordStore = new Proxy(record, { get: (target, key) => (key === 'read' ? async (q: Parameters<RecordStore['read']>[0]) => { const page = await target.read(q); read.push(...page); return page; } : (target as unknown as Record<string | symbol, unknown>)[key as string]) }) as RecordStore;
    const reopened = await openAsks({ record: counted, now: () => now, deliver: () => undefined });
    expect(await reopened.inbox()).toEqual(held);
    expect(held.map((row) => row.ask).sort()).toEqual([open, live].sort());
    expect(read.filter((e) => e.kind === 'tool.before').map((e) => e.session)).toEqual(Array.from({ length: 64 }, (_, i) => `E${i + 6}`));
  });

  it('keeps a session\'s decision past 64 newer ended sessions: resumed, it is never asked the same question again (#824)', async () => {
    await start('SRES', 'TRES');
    const first = await asks.raise(agent('SRES'), 'deep_ask.taste', taste('header'));
    await asks.answer(card, first, { option: 'green' });
    const [saved] = await events('decision.created');
    expect((saved!.data as Obj).scope, 'a session in no repo saves your answer at its session').toBe('session:SRES');
    const decision = `decision:${saved!.id}`;
    await append(hook('SRES'), 'session.end', { reason: 'other' });
    for (let i = 0; i < 64; i++) {
      await start(`E${i}`, `E${i}`);
      await append(hook(`E${i}`), 'session.end', { reason: 'other' });
    }
    await start('SRES', 'TRES');
    const off = asks.registerResolver('test/resolver', () => ({ answer: 'green', because: decision }));
    try {
      const again = await asks.raise(agent('SRES'), 'deep_ask.taste', taste('header'));
      expect(await asks.refusals(again)).toEqual([]);
      expect(await outcome(again)).toBe('decided_for_you');
    } finally {
      off();
    }
  });

  it('revokes a decision whose session left memory, and the revocation holds when that session resumes (#824)', async () => {
    await start('SRES', 'TRES');
    const first = await asks.raise(agent('SRES'), 'deep_ask.taste', taste('header'));
    await asks.answer(card, first, { option: 'green' });
    const decision = `decision:${(await events('decision.created'))[0]!.id}`;
    await append(hook('SRES'), 'session.end', { reason: 'other' });
    for (let i = 0; i < 64; i++) {
      await start(`E${i}`, `E${i}`);
      await append(hook(`E${i}`), 'session.end', { reason: 'other' });
    }
    await asks.revokeDecision(card, decision);
    await expect(asks.revokeDecision(card, decision)).rejects.toThrow(/already revoked/);
    await start('SRES', 'TRES');
    const off = asks.registerResolver('test/resolver', () => ({ answer: 'green', because: decision }));
    try {
      const again = await asks.raise(agent('SRES'), 'deep_ask.taste', taste('header'));
      expect(await asks.refusals(again)).toMatchObject([{ decision, reason: expect.stringContaining('revoked') }]);
      expect(await outcome(again)).toBe('unanswered');
    } finally {
      off();
    }
  });

  it('a decision saved from an ask that left memory still carries the size bound of that ask\'s change (#824)', async () => {
    const merge = (lines: number): Obj => ({
      kind: 'authority', may_answer: 'trusted_path', question: 'Merge the fix?', options: [{ id: 'merge', label: 'Merge', decision: 'allow' }, { id: 'hold', label: 'Hold', decision: 'deny' }],
      recommended: null, deadline: T0 + 24 * HOUR, fallback: 'you', default: 'hold', provisional: false, owner: 'you',
      subject: { effect: 'merge', target: { kind: 'pr', ref: 'pr:1', owner: 'thread:TOTHER' }, change: { kind: 'fix', lines, paths: ['src/a.ts'] } },
      pinned_to: { kind: 'commit', ref: sha(`pr 1 ${lines}`).slice(0, 40) },
    });
    const plan = { steps: [{ does: 'Merge the pull request', changes: ['main'], undo: 'git revert', public: true, cost: 0 }], diff: sha('merge') };
    const coreOf = (session: string): Connection => ({ writer: 'core', ...who, session });
    await start('SOLD', 'TOLD');
    const old = await asks.raise(coreOf('SOLD'), 'effect.merge', merge(10), plan);
    const key = String(((await events('ask.created')).find((e) => `ask:${e.id}` === old)!.data as Obj).key);
    await append(coreOf('SOLD'), 'ask.cancelled', { answer: 'hold', plan_hash: null, decision: 'none' }, old);
    await append(hook('SOLD'), 'session.end', { reason: 'other' });
    for (let i = 0; i < 64; i++) {
      await start(`E${i}`, `E${i}`);
      await append(hook(`E${i}`), 'session.end', { reason: 'other' });
    }
    await expect(asks.card(old)).rejects.toThrow('is no ask');
    // Saved from it once it left memory: the decision covers changes up to 50 lines, the floor of twice its ask's 10.
    const decisionId = id(now);
    await record.append({ writer: 'core', ...who }, { v: 1, id: decisionId, kind: 'decision.created', subject: old, ts: now, data: { key, scope: 'all', answer: 'merge', ask: old } });
    const decision = `decision:${decisionId}`;
    const off = asks.registerResolver('test/resolver', () => ({ answer: 'merge', because: decision }));
    try {
      await start('SNEW', 'TNEW');
      const big = await asks.raise(coreOf('SNEW'), 'effect.merge', merge(400), plan);
      expect(await asks.refusals(big)).toMatchObject([{ decision, reason: expect.stringContaining('50 lines') }]);
      expect(await outcome(big)).toBe('unanswered');
      const small = await asks.raise(coreOf('SNEW'), 'effect.merge', merge(40), plan);
      expect(await outcome(small)).toBe('decided_for_you');
    } finally {
      off();
    }
  });
});

describe('an answer that saves a decision (#319.43d13eb3, #22)', () => {
  it('syncs the record once: the answer and its decision are durable together, before the agent hears it', async () => {
    await record.close();
    const storage = testStorage();
    const path = join(dir, 'synced.db');
    record = await openRecord({ path, now: () => now, storage });
    const heard: string[] = [];
    asks = await openAsks({ record, now: () => now, deliver: (d) => { if (d.option !== null) heard.push(`${d.ask} ${storage.syncs().length}`); } });
    await start('S1', 'T1');
    const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    const before = storage.syncs().length;
    await asks.answer(card, handle, { option: 'green' });
    expect(storage.syncs().slice(before), 'one FULL commit for the answer and the decision it saves').toEqual([{ file: path, mode: 'full' }]);
    expect(heard, 'the agent hears the answer once it is durable').toEqual([`${handle} ${before + 1}`]);
    storage.cutPower();
    record = await openRecord({ path, now: () => now, storage });
    expect((await events('ask.answered')).map((e) => e.subject), 'the answer survives a power cut').toEqual([handle]);
    expect((await events('decision.created')).map((e) => (e.data as Obj).answer), 'and so does its decision').toEqual(['green']);
  });

  it('saves no decision when the record would refuse the answer: words over the answer\'s limit are refused first', async () => {
    await start('S1', 'T1');
    const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    for (const refused of [{ words: 'w'.repeat(8193) }, { words: 'half a pair \uD83D' }, { token: 't'.repeat(8193) }, { token: '\uD83D' }]) {
      await expect(asks.answer(card, handle, { option: 'green', ...refused }), Object.keys(refused)[0]).rejects.toThrow();
      expect(await events('ask.answered'), 'the ask is not answered').toEqual([]);
      expect(await events('decision.created'), 'so no decision is saved for the next ask of its kind').toEqual([]);
    }
    await asks.answer(card, handle, { option: 'green', words: 'w'.repeat(8192) });
    expect((await events('decision.created')).map((e) => (e.data as Obj).answer), 'words at the limit answer as before').toEqual(['green']);
  });

  it('settles only once the decision it saves is written, even when the record refuses the answer itself', async () => {
    await start('S1', 'T1');
    const handle = await asks.raise(agent('S1'), 'deep_ask.taste', taste('header'));
    let letGo!: () => void;
    const held = new Promise<void>((done) => { letGo = done; });
    let reached!: () => void;
    const asked = new Promise<void>((done) => { reached = done; });
    const real = record;
    // The record refuses the answer at once and takes the decision only when let go.
    const refusing = new Proxy(real, {
      get(target, key) {
        if (key === 'append') {
          return (c: Parameters<typeof real.append>[0], e: Parameters<typeof real.append>[1]) => e.kind === 'ask.answered' ? Promise.reject(Error('refused')) : e.kind === 'decision.created' ? (reached(), held.then(() => real.append(c, e))) : real.append(c, e);
        }
        const value = Reflect.get(target, key) as unknown;
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    });
    asks = await openAsks({ record: refusing, now: () => now, deliver: () => undefined });
    let settled = false;
    const answering = asks.answer(card, handle, { option: 'green' }).finally(() => { settled = true; });
    answering.catch(() => undefined);
    await asked;
    await new Promise((done) => setImmediate(done));
    expect(settled, 'the answer holds the asks until the decision it saves is through').toBe(false);
    letGo();
    await expect(answering).rejects.toThrow('refused');
  });

  it('an overrule settles only once the decision it overrules is written, even when the record refuses its new decision', async () => {
    const session = 'claude0003abcd';
    await start(session, 'T1');
    const decisionId = id(now);
    await record.append({ writer: 'core', ...who, session }, { v: 1, id: decisionId, kind: 'decision.created', ts: now, data: { key: sha('taste:header'), scope: `session:${session}`, answer: 'green', ask: `ask:${id(now)}` } });
    const off = asks.registerResolver('test/resolver', () => ({ answer: 'green', because: `decision:${decisionId}` }));
    let handle: string;
    try {
      handle = await asks.raise(agent(session), 'deep_ask.taste', taste('header'));
      expect(await outcome(handle)).toBe('decided_for_you');
    } finally {
      off();
    }
    let letGo!: () => void;
    const held = new Promise<void>((done) => { letGo = done; });
    let reached!: () => void;
    const asked = new Promise<void>((done) => { reached = done; });
    const real = record;
    // The record refuses the new decision at once and takes the overruling only when let go.
    const refusing = new Proxy(real, {
      get(target, key) {
        if (key === 'append') {
          return (c: Parameters<typeof real.append>[0], e: Parameters<typeof real.append>[1]) => e.kind === 'decision.created' ? Promise.reject(Error('refused')) : e.kind === 'decision.overruled' ? (reached(), held.then(() => real.append(c, e))) : real.append(c, e);
        }
        const value = Reflect.get(target, key) as unknown;
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    });
    asks = await openAsks({ record: refusing, now: () => now, deliver: () => undefined });
    let settled = false;
    const overruling = asks.overrule(card, handle, { option: 'blue' }).finally(() => { settled = true; });
    overruling.catch(() => undefined);
    await asked;
    await new Promise((done) => setImmediate(done));
    expect(settled, 'the overrule holds the asks until the overruling it writes is through').toBe(false);
    letGo();
    await expect(overruling).rejects.toThrow('refused');
  });
});

it('a worktree whose own remote is spelled user@host:path places that host and repo as repo, with no warning (#2129)', async () => {
  const git = repo();
  execFileSync('git', ['-C', git.path, 'remote', 'add', 'origin', 'git@example.com:octo/shop.git']);
  await start('SSCP', 'TSCP', git.path);
  const push: Obj = {
    kind: 'authority', may_answer: 'trusted_path', question: 'Push the fix?', options: [{ id: 'push', label: 'Push', decision: 'allow' }, { id: 'hold', label: 'Hold', decision: 'deny' }],
    recommended: null, deadline: T0 + 24 * HOUR, fallback: 'you', default: 'hold', provisional: false, owner: 'you', key: sha('push'), pinned_to: { kind: 'commit', ref: sha('push').slice(0, 40) },
  };
  const targets = [{ kind: 'repo' as const, ref: 'octo/shop' }, { kind: 'host' as const, ref: 'example.com' }];
  const plan = { steps: [{ does: 'Push the branch', changes: ['origin'], undo: 'git push --delete', public: true, cost: 0, targets }], diff: sha('push') };
  await asks.raise({ writer: 'core', ...who, session: 'SSCP' }, 'effect.push', push, plan);
  const [proposed] = await events('plan.proposed');
  expect(((proposed!.data as Obj).targets as Obj[]).map(({ kind, ref, origin, warning }) => ({ kind, ref, origin, warning }))).toEqual([
    { kind: 'repo', ref: 'octo/shop', origin: 'repo', warning: null },
    { kind: 'host', ref: 'example.com', origin: 'repo', warning: null },
  ]);
});
