import { expect, test } from 'vitest';
import { asksBesides, MIN, must, mustFail, waitUntil, type World } from '../1332/helpers.ts';
import type { ClaudeSession } from '../352/helpers.ts';
import { approvedRun, EIGHT, ends, liveOn, named, noAttemptOn, open, opensPullRequest, rowOf, SEVEN, startedOn, waitsForYourSession, yourSession } from './helpers.ts';

const BRANCH = `issue-${SEVEN}`;
const ONE_SLOT = `work through #${SEVEN} and #${EIGHT} with Claude Code, one at a time`;
const TWO_SLOTS = `work through #${SEVEN} and #${EIGHT} with Claude Code, two at a time`;
const ALONE = `work through #${SEVEN} with Claude Code, one at a time`;

interface Scene { w: World; yours: ClaudeSession; run: string }
async function sessionThenRun(scope: string, plant?: string): Promise<Scene> {
  const w = await open(plant);
  const yours = await yourSession(w, BRANCH);
  return { w, yours, run: await approvedRun(w, scope) };
}

async function theOtherIssueTakesTheSlot({ w, yours, run }: Scene): Promise<void> {
  const first = await waitUntil(() => w.launches()[0], 20 * MIN);
  must(first !== undefined, `BLOCKED: the run started neither #${SEVEN} nor #${EIGHT}`);
  await noAttemptOn(w, SEVEN, yours);
  must(first.issue === EIGHT, `the run's one slot goes to #${EIGHT}, and it went to #${first.issue}`);
  await waitsForYourSession(w, run, SEVEN, yours);
  const asks = (await asksBesides(w, run)).map((e) => String(e.data.question));
  must(!asks.length, `the wait asks nobody, and the record holds: ${asks.join('; ')}`);
}

test(named(1), async () => {
  await theOtherIssueTakesTheSlot(await sessionThenRun(ONE_SLOT));

  const planted = await sessionThenRun(ONE_SLOT, 'run-reads-only-itself');
  const beside = await waitUntil(() => planted.w.on(SEVEN)[0], 20 * MIN);
  expect(beside, `the planted run started nothing on #${SEVEN}, so it proves nothing`).toBeDefined();
  await mustFail("a run that doesn't read the session map", () => theOtherIssueTakesTheSlot(planted), [`#${SEVEN}`, planted.yours.id, beside!.session]);
}, 60 * MIN);

test(named(2, 'it ended with no pull request'), async () => {
  const { w, yours, run } = await sessionThenRun(TWO_SLOTS);
  await waitsForYourSession(w, run, SEVEN, yours);
  const end = await ends(w, yours);

  const launched = await waitUntil(() => w.on(SEVEN)[0], 10 * MIN);
  expect(launched, `#${SEVEN} is ready again once session ${yours.id} ended with no pull request, so its attempt starts`).toBeDefined();
  const attempts = await waitUntil(async () => { const all = startedOn(await w.events(), SEVEN); return all.length ? all : undefined; }, MIN);
  expect(attempts?.map((e) => e.data.attempt), `the record's attempts on #${SEVEN}`).toEqual([1]);
  expect(attempts![0]!.log_pos, `attempt 1 on #${SEVEN} started after session ${yours.id} ended`).toBeGreaterThan(end.log_pos);
}, 45 * MIN);

test(named(2, 'the twin, where it opened a pull request that links the issue'), async () => {
  const { w, yours, run } = await sessionThenRun(ALONE);
  await waitsForYourSession(w, run, SEVEN, yours);
  const pr = await opensPullRequest(w, yours, BRANCH, SEVEN);
  await ends(w, yours);

  await waitUntil(() => w.merged(SEVEN) || w.on(SEVEN).length > 0, 40 * MIN, 2000);
  await noAttemptOn(w, SEVEN, yours);
  expect(w.merged(SEVEN), `PR #${pr}, which session ${yours.id} opened for #${SEVEN}, is judged and landed`).toBe(true);
  const passed = await waitUntil(async () => (await rowOf(w, run, SEVEN))?.word === 'PASS', 5 * MIN);
  expect(passed, `#${SEVEN} reads PASS once PR #${pr} landed: ${JSON.stringify(await rowOf(w, run, SEVEN))}`).toBe(true);
  const landed = (await w.events()).filter((e) => e.kind === 'landing.made' && e.data.step === 'landed' && e.data.issue === SEVEN);
  expect(landed.map((e) => [e.data.pr, e.data.outcome]), `the landing of #${SEVEN}`).toEqual([[pr, 'PASS']]);
  await noAttemptOn(w, SEVEN, yours);
}, 75 * MIN);

interface TwoRuns { w: World; first: string; second: string }
async function twoRunsOnOneIssue(plant?: string): Promise<TwoRuns> {
  const w = await open(plant);
  const first = await approvedRun(w, ALONE);
  const working = await waitUntil(async () => w.on(SEVEN).length > 0 && liveOn(await w.events(), SEVEN).length > 0, 20 * MIN);
  must(working === true, `BLOCKED: ${first} started no attempt on #${SEVEN}`);
  const second = await approvedRun(w, TWO_SLOTS);
  const further = await waitUntil(async () => startedOn(await w.events(), EIGHT).length > 0, 20 * MIN);
  must(further === true, `BLOCKED: ${second} started no attempt on #${EIGHT}`);
  return { w, first, second };
}
async function oneAttemptBetweenThem({ w, first, second }: TwoRuns): Promise<void> {
  const live = liveOn(await w.events(), SEVEN);
  must(live.length === 1, `#${SEVEN} has ${live.length} live attempts: ${live.map((e) => `attempt ${e.data.attempt} of ${e.data.ask}`).join(' and ')}`);
  must(live[0]!.data.ask === first, `#${SEVEN}'s live attempt is ${first}'s, and the record holds it under ${live[0]!.data.ask}`);
  const row = await waitUntil(async () => {
    const r = await rowOf(w, second, SEVEN);
    return r?.word === 'queued' && r.waits_on?.includes(first) ? r : undefined;
  }, 5 * MIN);
  must(row !== undefined, `#${SEVEN}'s row in ${second} must read queued and name ${first}; it reads ${JSON.stringify(await rowOf(w, second, SEVEN) ?? null)}`);
  must(liveOn(await w.events(), SEVEN).length === 1 && w.on(SEVEN).length === 1, `#${SEVEN} got another attempt beside ${first}'s while ${second} waited`);
}

test(named(3), async () => {
  await oneAttemptBetweenThem(await twoRunsOnOneIssue());

  const planted = await twoRunsOnOneIssue('run-reads-only-itself');
  await mustFail('a run that reads only its own attempts', () => oneAttemptBetweenThem(planted), [`#${SEVEN}`, planted.first, planted.second]);
}, 75 * MIN);
