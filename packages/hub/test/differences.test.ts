import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { runCommandCheck } from '@deepbuild/checks-command';
import { sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { openCheckouts } from '@deepbuild/gate';
import type { LeaseTable } from '@deepbuild/leases';
import { openRecord, ulid, type RecordStore } from '@deepbuild/record';
import type { JobRecord, JobSpec } from '@deepbuild/runner';
import { openSupervisor } from '@deepbuild/supervisor';
import { shorten } from '../src/difference-checks.js';
import { Differences, type DifferencesOptions } from '../src/differences.js';
import type { GoalCheck } from '../src/goal.js';
import { writeApproved } from '../src/hub-shared.js';
import { referenceOf, type Reference } from '../src/reference.js';

const DAY = 86_400_000;
const MINUTE = 60_000;
const you = { writer: 'cli', actor: 'you', scope: 'you' } as const;
const slug = (fold: string): string => `import { readFileSync } from 'node:fs';\nconsole.log(readFileSync(0, 'utf8')${fold}.toLowerCase().replace(/[^a-z0-9]+/g, '-'));\n`;
const FOLDS_ACCENTS = ".normalize('NFD').replace(/\\p{M}/gu, '')";
const approval = (JSON.parse(readFileSync(new URL('../../contracts/fixtures/start.approval@5/01.json', import.meta.url), 'utf8')) as { data: Record<string, JsonValue> }).data;
const [ONE, TWO] = ['1', '2'].map((n) => `ask:01KRUN0000000000000000RVN${n}`) as [string, string];
interface Row { request: string; ask: string | null; row: number | null; check: string; sha256: string }
interface Odd { login?: string; posts: number[]; ends: string[]; offline?: boolean; hold?: Promise<void> }
interface Issue { number: number; body: string; user: { login: string } }
interface Page { waits_on: string | null; goal: { version: number; checks: GoalCheck[] }; differences: { commit: string; proposed: Row[]; dropped: { request: string; why: string }[]; left_out: { request: string; ask: string }[]; refused: string | null } | null }

const SOON = { timeout: 120_000, interval: 50 };
const ends: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });

async function shop(requests: string[]): Promise<{
  asks: Asks; record: RecordStore; differences: Differences; inputs: JobSpec['inputs'][]; repo: string; old: string; pass(ms: number): Promise<void>; lands(path: string, text: string): string;
  odd: Odd; issues: Issue[]; shown(ask: string, landed: string[], stopped?: string): Promise<Page>; compared(ask: string, landed: string[]): Promise<NonNullable<Page['differences']>>; core(kind: string, data: Record<string, unknown>, subject: string): Promise<void>;
}> {
  let ahead = 0;
  const now = (): number => Date.now() + ahead;
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'differences-')));
  ends.push(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(dir, 'repo');
  const git = (...args: string[]): string => execFileSync('git', ['-C', repo, '-c', 'user.name=Ann', '-c', 'user.email=ann@example.com', ...args], { encoding: 'utf8' }).trim();
  let head = '';
  const lands = (path: string, text: string): string => { writeFileSync(join(repo, path), text); git('add', '-A'); git('commit', '-q', '-m', path); return head = git('rev-parse', 'HEAD'); };
  mkdirSync(join(repo, 'bin'), { recursive: true });
  git('init', '-q', '-b', 'main');
  const old = lands('bin/slug.mjs', slug(FOLDS_ACCENTS));
  git('tag', 'legacy');
  lands('bin/slug.mjs', slug(''));
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  ends.push(() => record.close());
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const host = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
  ends.push(() => host.close());
  const checkouts = await openCheckouts({ store: join(dir, 'objects'), root: join(dir, 'checkouts'), kinds: [], host, leases: {} as LeaseTable, now });
  ends.push(() => checkouts.close());

  const inputs: JobSpec['inputs'][] = [];
  const odd: Odd = { posts: [], ends: [] };
  const issues: Issue[] = [];
  const held = new Map<string, Uint8Array>();
  const ended = new Map<string, { outcome: string; stdout: string }>();
  const keep = async (bytes: Uint8Array): Promise<string> => { held.set(sha256Hex(bytes), bytes); return sha256Hex(bytes); };
  const reference = await referenceOf({ clause: { command: 'node bin/slug.mjs', to: 'legacy', scope: '' }, folder: repo, head, git: async (...args) => git(...args), keep }) as Reference;
  const run: DifferencesOptions['run'] = async (r) => {
    if (r.approved) writeApproved(r.cwd, r.check, held.get(r.approved)!, 0o644);
    const handle = `run:${ulid(now())}`;
    const ran = await runCommandCheck({ host, run: handle, spec: { kind: 'command', runner: r.command, inputs: [r.check], depth: 'unit', oracle: 'code', contract: null }, checkout: r.cwd, deadline: 120_000, env: r.env });
    ended.set(handle, { outcome: ran.outcome, stdout: ran.output.stdout });
    return handle;
  };
  const appendCore: DifferencesOptions['appendCore'] = async (kind, data, extra = {}) => void await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 1, id: ulid(now()), kind, ts: now(), data: data as JsonValue, ...extra });
  const differences = new Differences({
    request: async (...[, , call]) => {
      if (call?.method !== 'POST') return Response.json(issues);
      const status = odd.posts.shift() ?? 201;
      if (status !== 201) return Response.json({}, { status });
      issues.push({ number: 9 + issues.length, body: (call.body as { body: string }).body, user: { login: 'ann' } });
      return Response.json(issues.at(-1), { status });
    },
    api: '', token: async () => undefined, login: async () => odd.login, raw: (query, values) => record.raw(query, values), appendCore,
    asks: () => asks, spaces: () => ({}) as ReturnType<DifferencesOptions['spaces']>, head: async () => { if (odd.offline) throw Error('no network'); return head; }, closed: () => false, now, plant: undefined, folder: dir,
    runner: () => ({
      submit: async (spec: JobSpec) => { inputs.push(spec.inputs); return { job: `run:${ulid(now())}`, state: 'running' } as JobRecord; },
      wait: async (job: string) => { await odd.hold; return { job, state: odd.ends.shift() ?? 'finished', result: JSON.stringify({ requests: requests.map((request) => ({ request, why: '' })) }) } as JobRecord; },
      status: async () => (odd.hold ? { blocked: { why: 'your plan window is at its reserve' } } : {}) as JobRecord,
    }),
    checkouts: () => checkouts, keep, fetch: async (sha256) => held.get(sha256)!, run, ended: async (handle) => ended.get(handle)!.outcome, output: async (handle) => ended.get(handle)!.stdout,
  });
  for (const ask of [ONE, TWO]) await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 5, id: ulid(now()), kind: 'start.approval', subject: ask, ts: now(), data: { ...approval, ask, repo, reference: { ...reference } } });

  const shown = async (ask: string, landed: string[], stopped?: string): Promise<Page> => {
    differences.turn({ ask, stopped, repo, slug: 'ann/shop', space: undefined, agents: ['claude-code'], reference, landed, session: undefined });
    return await differences.page({ ask, repo }, reference) as unknown as Page;
  };
  return {
    asks, record, differences, inputs, repo, old, odd, issues, lands, shown,
    pass: async (ms) => { ahead += ms; await asks.tick(); },
    core: (kind, data, subject) => appendCore(kind, data, { subject }),
    compared: async (ask, landed) => {
      const at = head;
      return vi.waitFor(async () => {
        const { differences: seen } = await shown(ask, landed);
        expect(seen).toMatchObject({ commit: at, refused: null });
        return seen!;
      }, SOON);
    },
  };
}

it('a second implementation answers from its own commit, a secret never reaches a check, and runs that name one command ask one at a time', async () => {
  const s = await shop(['Crème Brûlée', 'Hello World', 'password=hunter2']);
  const first = await s.compared(ONE, ['#1 PR #2']);
  expect(s.inputs).toEqual([[{ kind: 'result', ref: first.commit }, { kind: 'reference', ref: s.old }]]);
  expect(first.proposed).toMatchObject([{ request: 'Crème Brûlée', answer: 'creme-brulee', row: 1 }]);
  expect(first.dropped).toEqual([expect.objectContaining({ request: 'Hello World', why: 'its check passes on both' }), expect.objectContaining({ request: expect.not.stringContaining('hunter2'), why: expect.stringContaining('a secret') })]);
  await vi.waitFor(async () => expect(await s.shown(TWO, ['#5 PR #6'])).toMatchObject({ differences: null, waits_on: `the rows of ${ONE}'s run come first` }));
  await s.asks.answer(you, first.proposed[0]!.ask!, { option: 'deny', rows: [1] });
  const second = await s.compared(TWO, ['#5 PR #6']);
  expect(second.proposed).toMatchObject([{ request: 'Crème Brûlée', row: 1 }]);
  expect(second.proposed[0]!.ask).not.toBe(first.proposed[0]!.ask);
}, 300_000);

const allow = async (s: Awaited<ReturnType<typeof shop>>, ask: string): Promise<unknown> => s.asks.answer(you, ask, { option: 'allow', plan_hash: (await s.asks.card(ask)).plan!.hash, token: `click-${ask}` });

it("a default you undo puts its row back though the run has compared again since, and a yes given while it compares files the task at once, which no other run proposes", async () => {
  const s = await shop(['Crème Brûlée']);
  const { ask } = (await s.compared(ONE, ['#1 PR #2'])).proposed[0]!;
  await s.pass(DAY + 1000);
  s.lands('README.md', 'Pages are named by slug.\n');
  expect(await s.compared(ONE, ['#1 PR #2', '#3 PR #4'])).toMatchObject({ proposed: [], left_out: [{ request: 'Crème Brûlée', ask }] });
  await s.asks.undo(you, ask!);
  for (let turn = 0; turn < 5; turn += 1) {
    expect((await s.shown(ONE, ['#1 PR #2', '#3 PR #4'])).differences!.proposed).toMatchObject([{ request: 'Crème Brûlée', ask, row: 1 }]);
    await new Promise((done) => setTimeout(done, 100));
  }

  const landed = ['#1 PR #2', '#3 PR #4', '#7 PR #8'];
  let release = (): void => undefined;
  s.odd.hold = new Promise((done) => { release = done; });
  s.lands('NOTES.md', 'Slugs are lower case.\n');
  await vi.waitFor(async () => expect(await s.shown(ONE, landed)).toMatchObject({ waits_on: 'its job waits: your plan window is at its reserve' }), SOON);
  await allow(s, ask!);
  const goal = await vi.waitFor(async () => {
    const page = await s.shown(ONE, landed);
    expect(page.goal).toMatchObject({ version: 2, checks: [{ request: 'Crème Brûlée', task: 'ann/shop#9' }] });
    return page.goal;
  }, SOON);
  await vi.waitFor(async () => expect(await s.shown(TWO, ['#5 PR #6'])).toMatchObject({ differences: null, waits_on: `the comparison of ${ONE}'s run comes first` }), SOON);
  delete s.odd.hold;
  release();
  expect(await s.compared(TWO, ['#5 PR #6'])).toMatchObject({ proposed: [], dropped: [{ request: 'Crème Brûlée', why: `its check is already a task: ann/shop#9 of ${ONE}'s run` }] });

  const onMain = (landings: string): unknown => s.differences.onMain({ ask: ONE, repo: s.repo, space: undefined }, goal.checks, landings);
  const ran = (landings: string): Promise<unknown> => vi.waitFor(() => { const main = onMain(landings); expect(main).toBeDefined(); return main; }, SOON);
  expect(await ran('4')).toMatchObject({ passed: new Set() });
  const fixed = s.lands('bin/slug.mjs', slug(FOLDS_ACCENTS));
  s.odd.offline = true;
  onMain('4,10');
  await new Promise((done) => setTimeout(done, 100));
  s.odd.offline = false;
  expect(onMain('4,10')).toBeUndefined();
  await s.pass(MINUTE);
  expect(await ran('4,10')).toEqual({ commit: fixed, passed: new Set(['ann/shop#9']) });

  await s.core('work.state', { ask: ONE, issue: 9, word: 'closed', waits_on: null, why: 'its check passes on main' }, ONE);
  expect(await s.compared(TWO, ['#5 PR #6', '#9 closed'])).toMatchObject({ proposed: [], dropped: [{ request: 'Crème Brûlée', why: 'its check passes on both' }] });
}, 300_000);

it('each check you approve gets one task of its own, though the forge fails halfway or an earlier task held the same check', async () => {
  const s = await shop(['Crème Brûlée', 'Jalapeño']);
  const approved = async (run: string, landed: string[]): Promise<string[]> => {
    await allow(s, (await s.compared(run, landed)).proposed[0]!.ask!);
    return vi.waitFor(async () => {
      const { goal, waits_on } = await s.shown(run, landed);
      if (waits_on?.startsWith('it tries again each minute')) await s.pass(MINUTE);
      expect(goal.checks).toHaveLength(2);
      return goal.checks.map((c) => c.task);
    }, SOON);
  };
  s.odd.posts = [201, 502];
  expect(await approved(ONE, ['#1 PR #2'])).toEqual(['ann/shop#9', 'ann/shop#10']);
  expect(s.issues).toHaveLength(2);
  for (const issue of [9, 10]) await s.core('work.state', { ask: ONE, issue, word: 'PASS', waits_on: null, why: 'landed' }, ONE);
  s.odd.login = 'ann';
  expect(await approved(TWO, ['#5 PR #6'])).toEqual(['ann/shop#11', 'ann/shop#12']);
}, 300_000);

it('a stopped run compares nothing, a failed comparison is tried again when its page says, and requests past a hundred dropped ones are still checked', async () => {
  const s = await shop(['Crème Brûlée', 'Hello World']);
  await vi.waitFor(async () => expect(await s.shown(ONE, ['#1 PR #2'], "the run's pause")).toMatchObject({ differences: null, waits_on: "it waits on the run's pause" }), SOON);
  expect(s.inputs).toHaveLength(0);
  s.odd.ends = ['stopped'];
  await vi.waitFor(async () => expect(await s.shown(ONE, ['#1 PR #2'])).toMatchObject({ differences: { refused: expect.stringContaining('ended stopped') }, waits_on: expect.stringMatching(/^it tries again at 20/) }), SOON);
  await s.pass(MINUTE);
  await s.shown(ONE, ['#1 PR #2']);
  await new Promise((done) => setTimeout(done, 100));
  expect(s.inputs).toHaveLength(1);
  await s.pass(MINUTE);
  const first = await s.compared(ONE, ['#1 PR #2']);
  expect(first).toMatchObject({ proposed: [{ request: 'Crème Brûlée' }], dropped: [{ request: 'Hello World' }] });
  await s.asks.answer(you, first.proposed[0]!.ask!, { option: 'deny' });

  const passes = async (run: string): Promise<{ more: number; candidates: { outcome: string }[] }[]> => ((await s.record.raw(`SELECT data FROM events WHERE kind = 'work.compared' AND subject = ? ORDER BY log_pos`, [run])) as { data: string }[]).map((r) => JSON.parse(r.data) as { more: number; candidates: { outcome: string }[] });
  const cut = (await passes(ONE)).at(-1)!;
  await s.core('work.compared', { ...cut, ask: TWO, landed: ['#5 PR #6'], more: 1, candidates: cut.candidates.filter((c) => c.outcome === 'dropped') }, TWO);
  await vi.waitFor(async () => expect((await s.shown(TWO, ['#5 PR #6'])).differences).toMatchObject({ proposed: [{ request: 'Crème Brûlée' }], dropped: [{ request: 'Hello World' }] }), SOON);
  expect((await passes(TWO)).map((p) => p.candidates.length)).toEqual([1, 1]);
}, 300_000);

it('a cut never leaves half of a character the record would refuse', () => {
  expect(shorten('Fêtes 🎉🎉', 8)).toBe('Fêtes …');
  expect(shorten('Fêtes 🎉🎉', 9)).toBe('Fêtes 🎉…');
});
