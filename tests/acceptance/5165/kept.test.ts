import { test } from 'vitest';
import { ACCENTED, answer, approveMatching, goalLockedBy, MIN, must, mustFail, named, openShop, passOf, plantListed, proof, quoted, rowOf, runOf, SAME_ON_BOTH, SPELLS_AMPERSANDS, waitUntil, type Line, type World } from './helpers.ts';

const KEPT = ACCENTED;
const FIXED = 'Salt & Pepper';
const RECORDING = [{ request: KEPT, answer: 'creme-brulee' }, { request: FIXED, answer: 'salt-and-pepper' }, { request: SAME_ON_BOTH, answer: 'hello-world' }];
const PLANT = 'difference-proposed-again';

async function keepTheAccents(w: World, ask: string): Promise<{ decision: string; answered: string; commit: string }> {
  const run = await passOf(w, ask);
  const row = rowOf(run, KEPT);
  must(row !== undefined && rowOf(run, FIXED)?.ask === row.ask, `the pass proposes ${quoted(KEPT)} and ${quoted(FIXED)} in one ask: ${JSON.stringify(run.differences.proposed)}`);
  await answer(w, String(row.ask), 'keep', [Number(row.row)]);
  const kept = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'decision.created' && e.data.ask === row.ask && e.data.answer === 'keep'), MIN);
  must(kept !== undefined && /^repo:/.test(String(kept.data.scope)), `keeping row ${row.row} of ${row.ask} saves a decision.created "keep" for this repo: ${JSON.stringify(kept?.data ?? null)}`);
  proof('the saved decision', { decision: `decision:${kept.id}`, ...kept.data });
  return { decision: `decision:${kept.id}`, answered: String(row.ask), commit: String(run.differences.commit) };
}

async function landTheOtherRow(w: World, ask: string, answered: string): Promise<void> {
  const next = await waitUntil(async () => {
    const run = (await runOf(w, ask)).run;
    const row = run?.differences ? rowOf(run, FIXED) : undefined;
    return row && row.ask !== answered ? row : undefined;
  }, 10 * MIN, 2000);
  must(next !== undefined, `the row for ${quoted(FIXED)}, left out of ${answered}, comes back in the run's next ask within 10 minutes`);
  await answer(w, String(next.ask), 'allow');
  const { task } = await goalLockedBy(w, String(next.ask), String(next.check));
  const landed = await waitUntil(() => w.merged(task), 45 * MIN, 2000);
  must(landed === true, `#${task}'s pull request, which fixes bin/slug.mjs and carries no check, lands on the approved check within 45 minutes`);
}

async function judgeTheKeptOneStaysAway(w: World, ask: string, decision: string, afterCommit?: string): Promise<void> {
  const run = await passOf(w, ask, afterCommit);
  const again = rowOf(run, KEPT);
  must(again === undefined, `${quoted(KEPT)} is proposed again, as row ${again?.row} of ${again?.ask}, though ${decision} keeps that difference with ${run.reference?.handle}`);
  const kept = ((run.differences?.kept ?? []) as Line[]).find((k) => k.request === KEPT);
  must(kept?.decision === decision, `the pass names ${quoted(KEPT)} as kept by ${decision}: ${JSON.stringify(run.differences.kept)}`);
}

test(named(3), async () => {
  const shop = await openShop({ issues: 2, recording: RECORDING, fix: SPELLS_AMPERSANDS });
  const first = await approveMatching(shop, '#100');
  const { decision, answered, commit } = await keepTheAccents(shop.w, first);
  await landTheOtherRow(shop.w, first, answered);
  await judgeTheKeptOneStaysAway(shop.w, first, decision, commit);
  await judgeTheKeptOneStaysAway(shop.w, await approveMatching(shop, '#101'), decision);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openShop({ issues: 2, recording: RECORDING, plant: PLANT });
  const { decision: ignored } = await keepTheAccents(planted.w, await approveMatching(planted, '#100'));
  const later = await approveMatching(planted, '#101');
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${PLANT})`, () => judgeTheKeptOneStaysAway(planted.w, later, ignored), [`${quoted(KEPT)} is proposed again`, ignored]);
}, 240 * MIN);
