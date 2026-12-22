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
const you = { writer: 'cli', actor: 'you', scope: 'you' } as const;
const slug = (fold: string): string => `import { readFileSync } from 'node:fs';\nconsole.log(readFileSync(0, 'utf8')${fold}.toLowerCase().replace(/[^a-z0-9]+/g, '-'));\n`;
const FOLDS_ACCENTS = ".normalize('NFD').replace(/\\p{M}/gu, '')";
const approval = (JSON.parse(readFileSync(new URL('../../contracts/fixtures/start.approval@5/01.json', import.meta.url), 'utf8')) as { data: Record<string, JsonValue> }).data;
const [ONE, TWO] = ['1', '2'].map((n) => `ask:01KRUN0000000000000000RVN${n}`) as [string, string];
interface Row { request: string; ask: string | null; row: number | null; check: string; sha256: string }
interface Page { waits_on: string | null; goal: { version: number; checks: GoalCheck[] }; differences: { commit: string; proposed: Row[]; dropped: { request: string; why: string }[]; left_out: { request: string; ask: string }[]; refused: string | null } | null }

const ends: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });

async function shop(requests: string[]): Promise<{
  asks: Asks; record: RecordStore; differences: Differences; inputs: JobSpec['inputs'][]; repo: string; old: string; pass(ms: number): Promise<void>; lands(path: string, text: string): string;
  shown(ask: string, landed: string[]): Promise<Page>; compared(ask: string, landed: string[]): Promise<NonNullable<Page['differences']>>; core(kind: string, data: Record<string, unknown>, subject: string): Promise<void>;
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
    request: async (...[, , call]) => (call?.method === 'POST' ? Response.json({ number: 9 }, { status: 201 }) : Response.json([])),
    api: '', token: async () => undefined, login: async () => undefined, raw: (query, values) => record.raw(query, values), appendCore,
    asks: () => asks, spaces: () => ({}) as ReturnType<DifferencesOptions['spaces']>, head: async () => head, closed: () => false, now, plant: undefined, folder: dir,
    runner: () => ({
      submit: async (spec: JobSpec) => { inputs.push(spec.inputs); return { job: `run:${ulid(now())}`, state: 'running' } as JobRecord; },
      wait: async (job: string) => ({ job, state: 'finished', result: JSON.stringify({ requests: requests.map((request) => ({ request, why: '' })) }) }) as JobRecord,
    }),
    checkouts: () => checkouts, keep, fetch: async (sha256) => held.get(sha256)!, run, ended: async (handle) => ended.get(handle)!.outcome, output: async (handle) => ended.get(handle)!.stdout,
  });
  for (const ask of [ONE, TWO]) await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 5, id: ulid(now()), kind: 'start.approval', subject: ask, ts: now(), data: { ...approval, ask, repo, reference: { ...reference } } });

  const shown = async (ask: string, landed: string[]): Promise<Page> => {
    differences.turn({ ask, paused: false, repo, slug: 'ann/shop', space: undefined, agents: ['claude-code'], reference, landed, session: undefined });
    return await differences.page({ ask, repo }, reference) as unknown as Page;
  };
  return {
    asks, record, differences, inputs, repo, old, lands, shown,
    pass: async (ms) => { ahead += ms; await asks.tick(); },
    core: (kind, data, subject) => appendCore(kind, data, { subject }),
    compared: async (ask, landed) => {
      const at = head;
      return vi.waitFor(async () => {
        const { differences: seen } = await shown(ask, landed);
        expect(seen).toMatchObject({ commit: at, refused: null });
        return seen!;
      }, { timeout: 120_000, interval: 50 });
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

it("a default you undo puts its row back though the run has compared again since, and another run waits until the task your yes files is done", async () => {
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
  await s.asks.answer(you, ask!, { option: 'allow', plan_hash: (await s.asks.card(ask!)).plan!.hash, token: 'click-1' });
  const goal = await vi.waitFor(async () => {
    const page = await s.shown(ONE, ['#1 PR #2', '#3 PR #4']);
    expect(page.goal).toMatchObject({ version: 2, checks: [{ request: 'Crème Brûlée', task: 'ann/shop#9' }] });
    return page.goal;
  });
  await vi.waitFor(async () => expect(await s.shown(TWO, ['#5 PR #6'])).toMatchObject({ differences: null, waits_on: `ann/shop#9 of ${ONE}'s run comes first` }));

  const onMain = (landed: string): Promise<unknown> => vi.waitFor(() => {
    const ran = s.differences.onMain({ ask: ONE, repo: s.repo, space: undefined }, goal.checks, landed);
    expect(ran).toBeDefined();
    return ran;
  }, { timeout: 120_000, interval: 50 });
  expect(await onMain('4')).toMatchObject({ passed: new Set() });
  const fixed = s.lands('bin/slug.mjs', slug(FOLDS_ACCENTS));
  expect(await onMain('4,10')).toEqual({ commit: fixed, passed: new Set(['ann/shop#9']) });

  await s.core('work.state', { ask: ONE, issue: 9, word: 'closed', waits_on: null, why: 'its check passes on main' }, ONE);
  expect(await s.compared(TWO, ['#5 PR #6'])).toMatchObject({ proposed: [], dropped: [{ request: 'Crème Brûlée', why: 'its check passes on both' }] });
}, 300_000);

it('a cut never leaves half of a character the record would refuse', () => {
  expect(shorten('Fêtes 🎉🎉', 8)).toBe('Fêtes …');
  expect(shorten('Fêtes 🎉🎉', 9)).toBe('Fêtes 🎉…');
});
