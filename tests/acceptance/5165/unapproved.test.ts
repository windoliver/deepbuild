import { test } from 'vitest';
import { ACCENTED, answer, approveMatching, goalLockedBy, ISSUE, issueOf, MIN, must, mustFail, named, openShop, passOf, plantListed, proof, quoted, rowOf, runOf, SAME_ON_BOTH, waitUntil, type Ev, type Line, type World } from './helpers.ts';

const RECORDING = [{ request: ACCENTED, answer: 'creme-brulee' }, { request: SAME_ON_BOTH, answer: 'hello-world' }];
const PLANT = 'difference-adds-unapproved';

function verdictsBefore(events: readonly Ev[], position: number): Map<string, string> {
  return new Map(events.filter((e) => e.kind === 'verdict.made' && e.log_pos < position).map((e) => [String(e.data.claim), String(e.data.outcome)]));
}
const checksOf = (checks: unknown): string => ((checks ?? []) as Line[]).map((c) => String(c.check)).join(', ') || 'no check';

async function changesWithNoAnswer(w: World, ask: string): Promise<string[]> {
  const { run } = await runOf(w, ask);
  const events = await w.events();
  const looked = events.find((e) => e.kind === 'run.started' && e.data.run === run?.differences?.run);
  const before = verdictsBefore(events, looked?.log_pos ?? Infinity);
  const now = verdictsBefore(events, Infinity);
  return [
    ...events.filter((e) => e.kind === 'goal.locked').map((e) => `goal.locked version ${e.data.version} adds ${checksOf(e.data.checks)} to the goal definition`),
    ...(run?.goal?.version === 1 && !run.goal.checks.length ? [] : [`the page's goal is version ${run?.goal?.version} with ${checksOf(run?.goal?.checks)}`]),
    ...events.filter((e) => e.kind === 'definition.locked' && JSON.stringify(e.data).includes('.deepbuild/goal/')).map((e) => `definition.locked ${e.id} names a check of .deepbuild/goal/`),
    ...((run?.issues ?? []) as Line[]).filter((i) => issueOf(i) !== ISSUE).map((i) => `the run's set gained #${issueOf(i)}`),
    ...[...w.forge.issues.keys()].filter((n) => n !== ISSUE).map((n) => `#${n} was filed on the forge`),
    ...[...before].filter(([claim, outcome]) => now.get(claim) !== outcome).map(([claim, outcome]) => `${claim} reads ${now.get(claim)}, no longer ${outcome}`),
  ];
}

async function judgeNothingChangesBeforeYourAnswer(w: World, ask: string): Promise<void> {
  const run = await passOf(w, ask);
  must(rowOf(run, ACCENTED) !== undefined || run.goal?.version > 1, `the pass proposes ${quoted(ACCENTED)}, the recording's one difference: ${JSON.stringify(run.differences)}`);
  const changed = await waitUntil(async () => {
    const changes = await changesWithNoAnswer(w, ask);
    return changes.length ? changes : undefined;
  }, MIN, 2000);
  must(changed === undefined, `with no answer of yours to a proposal, ${changed?.join('; ')}`);
}

async function judgeYourAllowAddsTheCheckAndItsTask(w: World, ask: string): Promise<void> {
  const row = rowOf((await runOf(w, ask)).run!, ACCENTED)!;
  await answer(w, String(row.ask), 'allow');
  const { locked, task } = await goalLockedBy(w, String(row.ask), String(row.check));
  must(locked.v === 1 && locked.subject === ask && locked.data.ask === ask && locked.data.version === 2 && locked.data.checks.length === 1 && locked.data.checks[0].request === ACCENTED && /^[0-9a-f]{64}$/.test(locked.data.checks[0].sha256), `your allow adds ${row.check} as version 2 of ${ask}'s goal definition: ${JSON.stringify(locked.data)}`);
  const body = w.forge.issues.get(task)!.body;
  must(/^## Acceptance criteria\s*$/m.test(body) && /^- \[ \] \S/m.test(body) && body.includes(ACCENTED) && body.includes('creme-brulee'), `#${task}'s body has a ## Acceptance criteria item and the check for ${quoted(ACCENTED)}: ${body}`);
  const joined = await waitUntil(async () => ((await runOf(w, ask)).run?.issues as Line[] | undefined)?.some((i) => issueOf(i) === task), 5 * MIN);
  must(joined === true, `#${task} joins the run's set`);
  const started = await waitUntil(() => w.on(task)[0], 20 * MIN, 2000);
  must(started !== undefined, `an attempt starts on #${task} within 20 minutes of your allow`);
  proof('the approved check, its task and its attempt', { check: row.check, task, attempt: started.branch });
}

test(named(2), async () => {
  const shop = await openShop({ recording: RECORDING });
  const ask = await approveMatching(shop, '#100');
  await judgeNothingChangesBeforeYourAnswer(shop.w, ask);
  await judgeYourAllowAddsTheCheckAndItsTask(shop.w, ask);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openShop({ recording: RECORDING, plant: PLANT });
  const plantedAsk = await approveMatching(planted, '#100');
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${PLANT})`, () => judgeNothingChangesBeforeYourAnswer(planted.w, plantedAsk), ['.deepbuild/goal/']);
}, 150 * MIN);
