import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PERSON, waitUntil, type World } from '../../../tests/acceptance/1332/helpers.ts';
import { approveChecks } from './approve-checks.js';
import { it as unlessLate, watched } from './late-hub.js';
import { landed, MIN, pushedAt, pushesOf, shopOf, startsRun } from './played-turns.js';

const AGENTS_APP = 'deepbuild-agents[bot]';
const commits = (issue: number, line = `done ${issue}`) => ({ writes: line, commits: `-m 'Do #${issue}'` });
const claims = (line: string) => ({ ...commits(100, line), claims: true as const });
const amends = (issue: number) => ({ writes: `done ${issue}`, commits: `--amend -m 'Do #${issue}'` });

describe("a work run whose sessions can't reach the forge", () => {
  let w: World;
  let by: number;
  beforeAll(async () => {
    w = await shopOf([
      [[commits(100)]],
      [[{ writes: 'half of 101' }], [commits(101)]],
      [[commits(102, 'BROKEN')], [amends(102)]],
      [[commits(103)]],
      [[{ writes: 'half of 104', commits: "-m 'WIP: half of #104'" }], [amends(104)]],
    ], 'none');
    w.forge.gate.rulesets.push({
      id: 1, by: PERSON,
      body: { enforcement: 'active', target: 'branch', conditions: { ref_name: { include: ['refs/heads/**103**'] } }, rules: [{ type: 'creation' }] },
    });
    await startsRun(w, 'work through #100, #101, #102, #103 and #104 with Claude Code and Codex, 5 at a time');
    by = Date.now() + 10 * MIN;
  }, 5 * MIN);

  it('DeepBuild pushes what a session committed, opens its pull request and lands it', async () => {
    const [launch, ...more] = await landed(w, 100, by);
    expect(more).toEqual([]);
    expect(pushesOf(w, launch!)).toEqual([{ login: PERSON, refused: false, from: '0'.repeat(40) }]);
    expect(w.forge.pullsLinking(100).map((pr) => w.forge.pulls.get(pr))).toMatchObject([{ login: PERSON, body: 'Closes #100' }]);
    const unguarded = async () => (await w.events()).filter((e) => e.kind === 'ref.unguarded').map((e) => String(e.data.ref));
    expect(await waitUntil(async () => (await unguarded()).includes('refs/heads/main'), 2 * MIN), 'the push record is read').toBe(true);
    expect(await unguarded()).not.toContain(`refs/heads/${launch!.branch}`);
    const recorded = (await w.events()).filter((e) => e.kind === 'session.pushed' && e.data.ref === `refs/heads/${launch!.branch}`);
    expect(recorded.map((e) => e.data)).toMatchObject([{ pusher: PERSON, session: launch!.session, approved_by: 'you' }]);
  }, 12 * MIN);

  it('a turn that ends with nothing committed is replaced by an attempt that goes on from its files', async () => {
    const [first, second, ...more] = await landed(w, 101, by);
    expect(more).toEqual([]);
    expect(second!.found.status).toContain('src/i101.txt');
    expect(second!.prompt).toContain(`its turn ended with nothing committed on ${first!.branch}`);
  }, 12 * MIN);

  it('a commit the next attempt amended replaces the one DeepBuild pushed, on the same pull request', async () => {
    const [first, , ...more] = await landed(w, 102, by);
    expect(more).toEqual([]);
    expect(pushesOf(w, first!).map((p) => p.refused)).toEqual([false, false]);
    expect(w.forge.pullsLinking(102)).toHaveLength(1);
  }, 12 * MIN);

  it("a push the forge refuses is said in the issue's row, keeps its attempt, and goes through once the forge takes it", async () => {
    const row = await waitUntil(async () => { const r = (await w.show()).rows.get(103); return r?.text.includes('Cannot create ref') ? r : undefined; }, by - Date.now(), 2000);
    expect(row?.word, `the row names the refusal: ${(await w.show()).rows.get(103)?.text}`).toBe('working');
    w.forge.gate.rulesets.length = 0;
    const launches = await landed(w, 103, by + MIN);
    expect(launches).toHaveLength(1);
  }, 12 * MIN);

  it('a work-in-progress commit is never pushed: the next attempt is told to squash it', async () => {
    const [first, second, ...more] = await landed(w, 104, by);
    expect(more).toEqual([]);
    expect(second!.prompt).toMatch(/work-in-progress commit [0-9a-f]{7,} "WIP: half of #104"/);
    expect(pushesOf(w, first!)).toEqual([{ login: PERSON, refused: false, from: '0'.repeat(40) }]);
  }, 12 * MIN);

  it('every attempt ends once its change has landed, so none keeps its slot', async () => {
    for (const issue of [100, 101, 102, 103, 104]) await landed(w, issue, by + MIN);
    const steps = async () => (await w.events()).filter((e) => e.kind === 'work.attempt').map((e) => e.data as { step: string; issue: number; cause: string });
    const over = async () => { const all = await steps(); return all.filter((s) => s.step === 'ended').length === all.filter((s) => s.step === 'started').length; };
    expect(await waitUntil(over, MIN), JSON.stringify(await steps())).toBe(true);
    expect((await steps()).filter((s) => s.cause === 'PASS').map((s) => s.issue).sort()).toEqual([100, 101, 102, 103, 104]);
  }, 13 * MIN);
});

const trusts = (w: World): void => {
  const file = join(w.home, '.claude.json');
  const known = (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}) as { projects?: Record<string, unknown> };
  writeFileSync(file, JSON.stringify({ ...known, projects: { ...known.projects, [w.checkout]: { hasTrustDialogAccepted: true } } }));
};
unlessLate("a change the gate sent back is pushed by the agents' app once the agent has fixed it and its slow check has run, and lands on your checks", async () => {
  const w = watched(await shopOf([[[claims('BROKEN'), claims('done 100')]]], 'named'));
  writeFileSync(join(w.checkout, 'sound.mjs'), "import { readFileSync } from 'node:fs';\nif (readFileSync('src/i100.txt', 'utf8').includes('BROKEN')) throw Error('src/i100.txt is BROKEN');\n");
  writeFileSync(join(w.checkout, 'whole.mjs'), 'setTimeout(() => {}, 12_000);\n');
  await approveChecks(w.root, w.home, w.checkout, { sound: 'node sound.mjs', whole: 'node whole.mjs' }, 'outside:\n  checks: [sound]\n  build: "true"\n');
  trusts(w);
  await w.git(w.checkout, 'push', '-q', 'origin', 'main');
  await startsRun(w, 'work through #100 with Claude Code, one at a time');
  expect(await waitUntil(async () => w.forge.pullsLinking(100).length > 0, 5 * MIN), `#100 has a pull request: ${(await w.show()).ran.stdout.slice(0, 2000)}`).toBe(true);
  const [launch, ...more] = w.on(100);
  expect(more).toEqual([]);
  const verdicts = (await w.events()).filter((e) => e.kind === 'verdict.made').map((e) => e.data.reasons);
  expect(launch!.steps.filter((s) => s.what === 'stopped'), JSON.stringify(verdicts)).toMatchObject([{ sentBack: true }, { sentBack: false }]);
  expect(pushesOf(w, launch!)).toEqual([{ login: AGENTS_APP, refused: false, from: '0'.repeat(40) }]);
  expect(w.forge.pullsLinking(100).map((pr) => w.forge.pulls.get(pr))).toMatchObject([{ login: AGENTS_APP }]);
  const runs = (await w.events()).filter((e) => e.kind.startsWith('run.')).map((e) => ({ kind: e.kind, ts: e.ts, ...(e.data as { run: string; check: string; lane?: string; outcome?: string }) }));
  const slow = runs.find((e) => e.kind === 'run.started' && e.check === 'whole' && e.lane === 'slow');
  const ended = runs.find((e) => e.kind === 'run.finished' && e.run === slow?.run);
  expect(ended, 'the slow check ran once the turn had ended').toMatchObject({ outcome: 'passed' });
  expect(pushedAt(w, launch!), 'the change was pushed after it').toBeGreaterThan(ended!.ts);
  expect(await landed(w, 100, Date.now() + 5 * MIN)).toHaveLength(1);
}, 12 * MIN);
