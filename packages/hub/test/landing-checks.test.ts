import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RecordedRun } from '@deepbuild/gate';
import { GateRunner, type ClaimCheck, type GateOptions } from '../src/gate-runner.js';
import { LandingJudge } from '../src/landing-judge.js';
import { Landing, onlyWindow } from '../src/landing.js';

const MIN = 60_000;
const CLAIM = 'claim:01';
const look = { req: 'req:1#R1', depth: 'unit', oracle: 'person', on_base: 'passes' };
const uncovered = { req: 'req:1#R2', depth: 'unit', oracle: 'code', on_base: 'passes' };
const budget = { ...uncovered, settled_by: 'budget-window' };
let dir: string;
let shop: string;
let main: string;
let head: string;
let commit: string;

const git = (...args: string[]): string =>
  execFileSync('git', ['-C', shop, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-landing-checks-')));
  shop = join(dir, 'shop');
  vi.stubEnv('HOME', dir);
  mkdirSync(shop);
  git('init', '-q', '-b', 'main');
  writeFileSync(join(shop, 'a.txt'), 'a\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'main');
  main = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-b', 'change');
  git('commit', '-q', '--allow-empty', '-m', 'the change');
  head = git('rev-parse', 'HEAD');
  commit = git('commit-tree', `${main}^{tree}`, '-p', main, '-p', head, '-m', 'merged');
  git('init', '-q', '--bare', join(dir, 'origin.git'));
  git('remote', 'add', 'origin', join(dir, 'origin.git'));
  git('push', '-q', 'origin', 'main', 'change');
  writeFileSync(join(dir, 'github.json'), JSON.stringify({ answers: [{ path: '/repos/acme/shop/issues/100', body: { title: 'One', body: '', user: { login: 'maya' }, updated_at: '1' } }] }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function judging(check: Partial<ClaimCheck>, requirements: object[] = [], untrusted?: 'project') {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout'], shouldAdvanceTime: true });
  let started!: () => void;
  let end!: (outcome: 'passed' | 'failed' | 'stopped') => void;
  const running = new Promise<void>((done) => { started = done; });
  const outcome = new Promise<'passed' | 'failed' | 'stopped'>((done) => { end = done; });
  const kernel = { stopping: false };
  const live = new Map<string, { landsOn: { untrusted?: 'project' | undefined } }>();
  let newest: ReturnType<GateRunner['verdictOf']>;
  const writes: (() => void)[] = [];
  const write = async (): Promise<void> => {
    const v = gate.verdictOf(CLAIM);
    const turn = gate.writing(CLAIM);
    await new Promise<void>((done) => { writes.push(done); });
    if (v && v.outcome !== 'pending') newest = v;
    gate.written(CLAIM, turn);
  };
  const gate: GateRunner = new GateRunner({
    raw: async () => [], now: () => Date.now(), core: {} as GateOptions['core'], append: async () => undefined,
    start: async () => { started(); return 'run:01'; },
    ended: async (run) => {
      const failures = (await outcome) === 'failed' ? [{ test: 'sound', message: 'it is loud', file: 'a.txt', line: 1 }] : [];
      return gate.recorded(run, {
        run, outcome: await outcome, testsRun: 1, failures, evidence: [], read: [], mask: null, exit: { code: failures.length, signal: null, cause: 'exit' },
        output: { stdout: '', stderr: '', sha256: { stdout: 'a'.repeat(64), stderr: 'a'.repeat(64) } }, attempts: [], seeded: [], contract: null,
      } as unknown as RecordedRun).outcome;
    },
    slots: () => ({ free: 1 }), budget_ms: MIN, hold_ms: MIN, stopping: () => false, stoodIn: async () => undefined, kept: async () => true,
    checkouts: () => ({
      budget: () => ({ since: Date.now() }), snapshot: async () => ({ commit, wrote: false, tree: git('rev-parse', `${commit}^{tree}`) }), checkout: async () => ({ dir: shop, commit }), ended: async () => undefined,
    }) as unknown as ReturnType<GateOptions['checkouts']>,
    invalid: async (_claim, _commit, reason) => { throw Error(reason); }, judged: write,
  });
  const judge = new LandingJudge({
    lane: () => undefined, written: () => undefined, forget: () => undefined, projectTrusted: async () => true,
    options: () => ({
      settings: { github: join(dir, 'github.json') }, kernel, state: () => ({ live }),
      services: {
        root: { dir }, now: () => Date.now(), gate,
        tasks: {
          lockedRequirements: async () => requirements.map((q) => ({ settled_by: null, ...q, text: 'fast enough', score: null, files: [] })),
          landing: async (r: { session: string; cwd: string }) => {
            const sound = { check: 'sound', approved: null, command: 'node sound.mjs', covers: [], depth: 'unit', on_base: 'passes', asserts: [], source: 'spec', ...check } as ClaimCheck;
            void gate.stop({ session: r.session, claim: CLAIM, task: 'task:1', cwd: r.cwd, base: main, requirements, checks: [sound], stopAt: Date.now() } as unknown as Parameters<GateRunner['stop']>[0]);
            if (untrusted) live.get(r.session)!.landsOn.untrusted = untrusted;
            await running;
            void write();
            return { claim: CLAIM, task: 'task:1' };
          },
        },
        record: {
          raw: async () => (newest ? [{ outcome: newest.outcome, requirements: JSON.stringify(newest.requirements), reasons: JSON.stringify(newest.reasons) }] : []),
        },
      },
    }),
  } as unknown as ConstructorParameters<typeof LandingJudge>[0]);
  const judged = judge.judgeLanding({ repo: 'acme/shop', checkout: shop, issue: 100, pr: 1, commit, main, head, session: 'land1' });
  let settled = false;
  void judged.finally(() => { settled = true; }).catch(() => undefined);
  await Promise.race([running, judged]);
  const after = async (ms: number, written = Infinity): Promise<void> => {
    await vi.advanceTimersByTimeAsync(1000);
    for (const done of writes.splice(0, written)) done();
    vi.setSystemTime(Date.now() + ms);
    await vi.advanceTimersByTimeAsync(1000);
  };
  return { judged, end, after, settled: () => settled, firstWriteFails: () => writes.shift(), hubStops: () => { kernel.stopping = true; } };
}

it('a landing takes the verdict of a check that declares two hours when it ends after one', async () => {
  const { judged, end, after, settled } = await judging({ deadline_ms: 120 * MIN });
  await after(60 * MIN);
  expect(settled()).toBe(false);
  end('passed');
  await after(0);
  expect(await judged).toMatchObject({ claim: CLAIM, outcome: 'PASS' });
}, MIN);

it('a landing whose check never ends stops waiting past what the check declares', async () => {
  const { judged, after } = await judging({ deadline_ms: 120 * MIN });
  await after(155 * MIN);
  expect(await judged).toBeUndefined();
}, MIN);

it('a change that waits on your answer is judged only once its checks ended, and by them', async () => {
  const { judged, end, after, settled } = await judging({}, [look]);
  await after(MIN);
  expect(settled()).toBe(false);
  end('failed');
  await after(0);
  expect(await judged).toMatchObject({ outcome: 'FAIL', reasons: expect.arrayContaining([expect.stringContaining('sound')]) });
}, MIN);

it('a change only the budget window keeps open is judged by its checks once they ended', async () => {
  const { judged, end, after, settled } = await judging({}, [budget]);
  await after(MIN);
  expect(settled()).toBe(false);
  end('passed');
  await after(0);
  expect(onlyWindow((await judged)!)).toBe(true);
}, MIN);

it('a verdict still being written again is not read, though an earlier write of it is done', async () => {
  const { judged, end, after, settled } = await judging({}, [budget]);
  end('passed');
  await after(0, 1);
  expect(settled()).toBe(false);
  await after(0);
  expect(onlyWindow((await judged)!)).toBe(true);
}, MIN);

it('a verdict is read once its newest write is done, though the one before it failed', async () => {
  const { end, after, settled, firstWriteFails } = await judging({}, [budget]);
  firstWriteFails();
  end('passed');
  await after(0);
  await vi.waitFor(() => expect(settled()).toBe(true), 10_000);
}, MIN);

it.each([['only the budget window keeps open', budget], ['has a requirement only a check your spec names covers', uncovered]])('a change that %s stays BLOCKED in a project you have not trusted, naming its folder', async (_what, requirement) => {
  const { judged, end, after } = await judging({}, [requirement], 'project');
  end('passed');
  await after(0);
  const held = (await judged)!;
  expect(held).toMatchObject({ outcome: 'BLOCKED', unblocks: [expect.stringContaining(shop)] });
  expect(onlyWindow(held)).toBe(false);
}, MIN);

it('a change that fails a check in a project you have not trusted goes back as failed, and says nothing of trust', async () => {
  const { judged, end, after } = await judging({}, [], 'project');
  end('failed');
  await after(0);
  const failed = (await judged)!;
  expect(failed.outcome).toBe('FAIL');
  expect(failed.reasons.join(' ')).not.toContain('trust');
}, MIN);

it.each([
  ['sound carried run:01 from claim:00 in land0', true],
  ["sound counts as the agent's own: the claim changed test/a.test.ts, which it loads", true],
  ['sound: run:01 failed and run:02 passed: it said sound carried run:01 from claim:00 in land0', false],
])('a change only the budget window keeps open, whose verdict adds "%s", lands: %s', (reason, lands) => {
  const verdict = { outcome: 'INVALID' as const, requirements: [{ req: budget.req, text: 'fast enough', settled_by: budget.settled_by, outcome: 'INVALID' }], reasons: [`${budget.req} is covered by no check`, reason] };
  expect(onlyWindow(verdict)).toBe(lands);
});

it('a folder left by a hub that died while it judged does not hold up the next landing', async () => {
  mkdirSync(join(dir, 'landing', 'trees', 'land1', 'src'), { recursive: true });
  const { judged, end, after } = await judging({});
  end('passed');
  await after(0);
  expect(await judged).toMatchObject({ outcome: 'PASS' });
}, MIN);

it("a change's own git hook never runs when its files are checked out to be judged", async () => {
  mkdirSync(join(shop, '.hooks'));
  writeFileSync(join(shop, '.hooks', 'post-checkout'), `#!/bin/sh\ntouch '${join(dir, 'hooked')}'\n`, { mode: 0o755 });
  git('add', '-A');
  git('commit', '-q', '-m', 'a hook');
  commit = git('commit-tree', 'HEAD^{tree}', '-p', main, '-p', 'HEAD', '-m', 'merged');
  git('config', 'core.hooksPath', '.hooks');
  const { judged, end, after } = await judging({});
  end('passed');
  await after(0);
  await judged;
  expect(existsSync(join(dir, 'hooked'))).toBe(false);
}, MIN);

it('a landing whose check a stopping hub cut short keeps no verdict', async () => {
  const { judged, end, after, hubStops } = await judging({});
  hubStops();
  end('stopped');
  await after(0);
  expect(await judged).toBeUndefined();
}, MIN);

const pull = (number: number, ref: string, sha: string): object => {
  const repo = { full_name: 'acme/shop' };
  return { number, body: `Closes #${99 + number}`, head: { ref, sha, repo }, base: { ref: 'main', repo }, updated_at: '2026-12-22T00:00:00Z', user: { login: 'maya' } };
};
const landingBy = (judge: (r: { pr: number; head: string; main: string }) => Promise<object | undefined>, over: object = {}, pulls = [pull(1, 'change', head)], statuses = (): number => 201): Landing => {
  const request = async (_api: string, path: string, call: { body?: { sha: string } } = {}): Promise<Response> => {
    if (path.includes('/pulls?')) return Response.json(pulls);
    if (!path.endsWith('/git/refs/heads/main')) return new Response('{}', { status: path.includes('/statuses/') ? statuses() : 404 });
    git('--git-dir', git('remote', 'get-url', 'origin'), 'update-ref', 'refs/heads/main', call.body!.sha);
    return Response.json({ object: { sha: call.body!.sha } });
  };
  return new Landing({
    request, root: dir, api: '', repoOf: () => 'acme/shop', plant: undefined, gateApp: () => undefined,
    token: async () => undefined, gateToken: async () => undefined, landingToken: async () => undefined, sendBack: async () => undefined, appendCore: async () => undefined, sync: async () => undefined, raw: async () => [],
    trusts: async () => true, untrustedHead: async () => undefined, headMoved: async () => undefined, ...over, verdict: async () => undefined, judge,
  } as unknown as ConstructorParameters<typeof Landing>[0]);
};

it('a change whose checks did not end in time is judged again the next time', async () => {
  const made = [undefined, { claim: CLAIM, outcome: 'FAIL', requirements: [], reasons: ['sound: run:01 failed'] }];
  const landing = landingBy(async () => made.shift());
  const held = async (): Promise<string[]> => (await landing.work(shop, [100])).held.map((h) => h.reason);
  expect(await held()).toEqual([expect.stringContaining('no verdict was made')]);
  expect(await held()).toEqual([expect.stringContaining('sound: run:01 failed')]);
}, MIN);

const answers: Record<string, { outcome: 'FAIL' | 'INCONCLUSIVE'; reasons: string[]; untrusted?: 'head' }> = {
  'and fails a check': { outcome: 'FAIL', reasons: ['sound: run:01 failed'], untrusted: 'head' },
  'and has a check with no answer': { outcome: 'INCONCLUSIVE', reasons: ['sound: run:01 overran its deadline'] },
};
it.each(Object.entries(answers))('a change that waits on your answer %s is held, and you are asked nothing', async (_what, judgement) => {
  const asked: string[] = [];
  const landing = landingBy(async () => ({ claim: CLAIM, requirements: [{ req: look.req, text: 'the look is right', settled_by: null, outcome: 'pending', oracle: 'person' }], ...judgement }), { untrustedHead: async () => sams });
  const round = await landing.work(shop, [100], async (call) => { asked.push(call.req); return 'ask:01'; });
  expect({ held: round.held.map((h) => h.calls ?? h.reason), landed: round.landed, asked }).toEqual({ held: [expect.stringContaining(judgement.reasons[0]!)], landed: [], asked: [] });
}, MIN);

const passes = { claim: CLAIM, outcome: 'PASS', requirements: [], reasons: [] };
const onYou = { ...passes, outcome: 'INCONCLUSIVE', requirements: [{ req: look.req, text: 'the look is right', settled_by: null, outcome: 'pending', oracle: 'person' }] };
const unclear = { ...passes, outcome: 'INCONCLUSIVE', reasons: ['sound: run:01 overran its deadline'] };
const verdicts: Record<string, [object | undefined, boolean, boolean?]> = {
  'stays while its change has no verdict': [undefined, false],
  'stays while its change waits only on your calls': [onYou, false],
  'stays while a check gives no clear answer': [unclear, false],
  'goes once its change fails': [{ ...passes, outcome: 'FAIL' }, true],
  'goes once nothing proves a requirement of its change': [{ ...passes, outcome: 'INVALID', requirements: [{ req: uncovered.req, text: 'fast enough', settled_by: null, outcome: 'INVALID' }] }, true],
  'goes once another attempt won its race, whatever a check says': [unclear, true, true],
};
it.each(Object.entries(verdicts))('the question about a head %s', async (_what, [verdict, goes, lost = false]) => {
  const closed: unknown[] = [];
  await landingBy(async () => verdict, { headMoved: async (_l: object, itself: unknown) => { closed.push(itself); }, held: async () => ({ why: 'its race', lost }) }).judgeAll(shop);
  expect(closed).toEqual([goes]);
}, MIN);

it.each([true, false])('a change that passes tells the question about its head whether its race is lost: %s', async (lost) => {
  const told: unknown[] = [];
  await landingBy(async () => passes, { held: async () => ({ why: 'its race', lost }), untrustedHead: async (_l: object, said: unknown) => { told.push(said); return sams; } }).judgeAll(shop);
  expect(told).toEqual([lost]);
}, MIN);

it.each([['lands where nothing it reaches is past a revert', false], ['is held where a release ships what it changes', true]])('a change that waits only on your calls, judged first in a round that raises none, raises them in the next and %s', async (_what, ships) => {
  writeFileSync(join(shop, 'a.txt'), 'b\n');
  git('commit', '-q', '-a', '-m', 'the change');
  git('push', '-q', 'origin', 'change');
  if (ships) {
    git('checkout', '-q', 'main');
    mkdirSync(join(shop, '.deepbuild'));
    writeFileSync(join(shop, '.deepbuild', 'done.yaml'), 'release:\n  paths: [a.txt]\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'a release');
    git('push', '-q', 'origin', 'main');
  }
  const [raised, posts]: [string[], number[]] = [[], []];
  const landing = landingBy(async () => onYou, {}, undefined, () => posts.push(201) && 201);
  await landing.judgeAll(shop);
  expect([raised, posts]).toEqual([[], []]);
  const round = async (): Promise<object> => landing.work(shop, [100], async (call) => { raised.push(call.req); return 'ask:01'; });
  expect(await round()).toMatchObject(ships ? { landed: [], held: [{ calls: ['ask:01'], reason: expect.stringContaining('it reaches a release') }] } : { landed: [{ pr: 1 }], held: [] });
  if (ships) await round();
  expect([raised, posts]).toEqual([[look.req], ships ? [] : [201]]);
}, MIN);

it('the question about a head goes once its change no longer merges with main', async () => {
  writeFileSync(join(shop, 'a.txt'), 'theirs\n');
  git('commit', '-q', '-a', '-m', 'one way');
  git('push', '-q', 'origin', 'change');
  git('checkout', '-q', 'main');
  writeFileSync(join(shop, 'a.txt'), 'yours\n');
  git('commit', '-q', '-a', '-m', 'another way');
  git('push', '-q', 'origin', 'main');
  const closed: unknown[] = [];
  const round = await landingBy(async () => passes, { headMoved: async (_l: object, itself: unknown) => { closed.push(itself); } }).judgeAll(shop);
  expect({ files: round.sent_back.map((b) => b.files), closed }).toEqual({ files: [['a.txt']], closed: [true] });
}, MIN);
const sams = { why: 'untrusted head: sam pushed it', asks: ['ask:01'] };
const unread = { why: "untrusted head: who pushed it couldn't be read", asks: [], unread: true };

it('a change kept as a pass does not land once its head is trusted no more', async () => {
  let doubt: object | undefined;
  const landing = landingBy(async () => passes, { trusts: async () => !doubt, untrustedHead: async () => doubt });
  expect(await landing.judgeAll(shop)).toMatchObject({ held: [] });
  doubt = sams;
  expect(await landing.land(shop)).toMatchObject({ landed: [], held: [{ reason: 'BLOCKED; untrusted head: sam pushed it; only your yes to ask:01 lands it', calls: ['ask:01'] }] });
}, MIN);

it('a change held while nobody could read who pushed it is judged again once somebody can, and not before', async () => {
  let judged = 0;
  let trusts = (): Promise<boolean> => Promise.reject(Error('502'));
  let doubt: object | undefined = unread;
  const landing = landingBy(async () => { judged += 1; return passes; }, { trusts: () => trusts(), untrustedHead: async () => doubt });
  const held = async (): Promise<object> => ({ held: (await landing.work(shop, [100])).held, judged });
  const waits = { held: [{ pr: 1, issue: 100, reason: "BLOCKED; untrusted head: who pushed it couldn't be read", unread: true }], judged: 1 };
  expect([await held(), await held()]).toEqual([waits, waits]);
  [trusts, doubt] = [async () => false, sams];
  const asks = { held: [{ pr: 1, issue: 100, reason: 'BLOCKED; untrusted head: sam pushed it; only your yes to ask:01 lands it', calls: ['ask:01'] }], judged: 2 };
  expect([await held(), await held()]).toEqual([asks, asks]);
  [trusts, doubt] = [async () => true, undefined];
  expect(await landing.work(shop, [100])).toMatchObject({ landed: [{ pr: 1 }], held: [] });
}, MIN);

it('a change held for its head says each round what holds it now, and is judged once', async () => {
  let judged = 0;
  let doubt: object = sams;
  const landing = landingBy(async () => { judged += 1; return passes; }, { trusts: async () => false, untrustedHead: async () => doubt });
  const reasons = async (): Promise<string[]> => [...(await landing.judgeAll(shop)).held, ...(await landing.land(shop)).held].map((h) => h.reason);
  const only = (who: string, ask: string): string => `BLOCKED; untrusted head: ${who} pushed it; only your yes to ${ask} lands it`;
  expect(await reasons()).toEqual([only('sam', 'ask:01'), only('sam', 'ask:01')]);
  doubt = { ...sams, left: true };
  expect(await reasons()).toEqual([expect.stringContaining('you left ask:01 waiting'), expect.stringContaining('you left ask:01 waiting')]);
  doubt = { why: 'untrusted head: kim pushed it', asks: ['ask:02'] };
  expect(await reasons()).toEqual([only('kim', 'ask:02'), only('kim', 'ask:02')]);
  doubt = unread;
  expect(await reasons()).toEqual([only('kim', 'ask:02'), only('kim', 'ask:02')]);
  doubt = { ...sams, left: true };
  expect((await landing.land(shop)).held).toMatchObject([{ reason: expect.stringContaining('you left ask:01 waiting') }]);
  expect(judged).toBe(1);
}, MIN);

it("a change kept as a pass waits while nobody can read who pushed it, and lands on the verdict it has", async () => {
  let judged = 0;
  let trusts = async (): Promise<boolean> => true;
  const landing = landingBy(async () => { judged += 1; return passes; }, { trusts: () => trusts() });
  await landing.judgeAll(shop);
  trusts = () => Promise.reject(Error('the forge answered 502'));
  const waits = { landed: [], held: [{ pr: 1, issue: 100, reason: expect.stringMatching(/who pushed [0-9a-f]{12} couldn't be read \(the forge answered 502\)/), unread: true }] };
  expect([await landing.work(shop, [100]), await landing.land(shop)]).toMatchObject([waits, waits]);
  trusts = async () => true;
  expect(await landing.land(shop)).toMatchObject({ landed: [{ pr: 1 }], held: [] });
  expect(judged).toBe(1);
}, MIN);

it('changes on branches whose names differ only in case, one of them from main, are each judged on their own commit', async () => {
  git('init', '-q', '--bare', '--ref-format=reftable', join(dir, 'both.git'));
  git('remote', 'set-url', 'origin', join(dir, 'both.git'));
  const theirs = git('commit-tree', `${main}^{tree}`, '-p', main, '-m', "another account's");
  git('push', '-q', 'origin', 'main', 'change', `${theirs}:refs/heads/Main`, `${theirs}:refs/heads/Change`);
  const pulls = [pull(1, 'change', head), pull(2, 'Change', theirs), pull(3, 'Main', theirs)];
  const judged: object[] = [];
  const closed: number[] = [];
  const landing = landingBy(async ({ pr, head: on, main: onto }) => { judged.push({ pr, head: on, main: onto }); return { ...passes, outcome: 'FAIL' }; }, { headMoved: async (l: { pr: number; head: string }) => { if (!l.head) closed.push(l.pr); } }, pulls);
  await landing.judgeAll(shop);
  expect(judged).toEqual([{ pr: 1, head, main }, { pr: 2, head: theirs, main }, { pr: 3, head: theirs, main }]);
  expect(git('rev-parse', 'refs/remotes/origin/main')).toBe(main);
  pulls.length = 0;
  await landing.land(shop);
  expect([git('for-each-ref', 'refs/deep/pull'), closed]).toEqual(['', [1, 2, 3]]);
}, MIN);

it('a change that cannot be judged is held alone, and the next one lands', async () => {
  const alone = git('commit-tree', `${main}^{tree}`, '-m', 'no history with main');
  const other = git('commit-tree', `${main}^{tree}`, '-p', main, '-m', 'links an issue that is not there');
  git('push', '-q', 'origin', `${alone}:refs/heads/alone`, `${other}:refs/heads/other`);
  const landing = landingBy(async ({ pr }) => { if (pr === 2) throw Error("issue #101 couldn't be read"); return passes; }, {}, [pull(1, 'alone', alone), pull(2, 'other', other), pull(3, 'change', head)]);
  expect(await landing.work(shop, [100, 101, 102])).toMatchObject({
    landed: [{ pr: 3 }], held: [{ pr: 1, reason: expect.stringContaining('unrelated histories'), unread: true }, { pr: 2, reason: expect.stringContaining("issue #101 couldn't be read"), unread: true }],
  });
}, MIN);

it("a pass whose status GitHub didn't take keeps its verdict, and lands once GitHub takes it", async () => {
  let judged = 0;
  const posts: number[] = [];
  const hub = (answer: () => number): Landing => landingBy(async () => { judged += 1; return passes; }, {}, undefined, () => { const status = answer(); posts.push(status); return status; });
  const waits = (why: string): object => ({ landed: [], held: [{ reason: expect.stringMatching(new RegExp(`^it lands once its verdict's status is posted: ${why}`)), unread: true }] });
  expect(await hub(() => 500).work(shop, [100])).toMatchObject(waits("the forge refused the verdict's status on [0-9a-f]{40}: 500"));
  expect(await hub(() => { throw Error('the network is down'); }).land(shop)).toMatchObject(waits('the network is down'));
  posts.length = 0;
  await hub(() => 201).judgeAll(shop);
  expect(await hub(() => 201).work(shop, [100])).toMatchObject({ landed: [{ pr: 1 }], held: [] });
  expect({ judged, posts }).toEqual({ judged: 1, posts: [201] });
}, MIN);

it('a change that first passes in the round that would land it waits for its race like any other', async () => {
  let outcome = 'FAIL';
  const landing = landingBy(async () => ({ ...passes, outcome }), { held: async () => ({ why: "#100's race is open", lost: false }) });
  await landing.judgeAll(shop);
  outcome = 'PASS';
  git('commit', '-q', '--allow-empty', '-m', 'fixed');
  git('push', '-q', 'origin', 'change');
  expect(await landing.land(shop)).toMatchObject({ landed: [], held: [{ pr: 1, reason: "#100's race is open" }] });
}, MIN);
