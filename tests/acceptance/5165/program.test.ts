import { test } from 'vitest';
import { ACCENTED, approveMatching, checkRun, differenceAsks, GOAL_CHECK, MIN, must, mustFail, named, openShop, passOf, planOf, plantListed, quoted, SAME_ON_BOTH, type Line, type World } from './helpers.ts';

const PROPOSES = [ACCENTED, SAME_ON_BOTH];
const REASON = 'its check passes on both';
const PLANT = 'difference-keeps-unreproduced';

async function judgeOnlyTheReproducedDifferenceIsProposed(w: World, run: Line): Promise<void> {
  const events = await w.events();
  const proposed = (run.differences?.proposed ?? []) as Line[];
  for (const p of proposed) {
    const [onResult, onReference] = [checkRun(events, p.result), checkRun(events, p.reference)];
    must(onResult?.outcome === 'failed' && onReference?.outcome === 'passed' && onResult.check === p.check && onReference.check === p.check, `${quoted(p.request)} is proposed as row ${p.row} of ${p.ask}, though its check ${p.check} ${onResult?.outcome ?? 'never ran'} on the result and ${onReference?.outcome ?? 'never ran'} on the reference: only a check that fails on the result and passes on the reference is proposed`);
  }
  const row = proposed.find((p) => p.request === ACCENTED);
  must(row !== undefined && proposed.length === 1 && row.answer === 'creme-brulee' && row.row === 1 && GOAL_CHECK.test(String(row.check)), `the job's one difference, ${quoted(ACCENTED)}, is proposed alone as row 1 with the reference's answer creme-brulee and a check .deepbuild/goal/<12 hex>.test.mjs: ${JSON.stringify(proposed)}`);
  const plan = planOf(events, String(row.ask));
  const steps = (plan?.steps ?? []) as Line[];
  must(steps.length === 1 && steps[0]!.changes[0] === row.check && String(steps[0]!.does).includes(ACCENTED) && differenceAsks(events).length === 1, `the run's proposal ask ${row.ask} gains one row: its newest plan.proposed has one step, changing ${row.check} and naming ${quoted(ACCENTED)}: ${JSON.stringify(plan ?? null)}`);
}

async function judgeTheDropIsNamed(w: World, run: Line): Promise<void> {
  const dropped = ((run.differences?.dropped ?? []) as Line[]).find((d) => d.request === SAME_ON_BOTH);
  must(dropped !== undefined && String(dropped.why).includes(REASON), `${quoted(SAME_ON_BOTH)}, whose check passes on both, is dropped with the reason "${REASON}": ${JSON.stringify(run.differences.dropped)}`);
  const events = await w.events();
  must(checkRun(events, dropped.result)?.outcome === 'passed' && checkRun(events, dropped.reference)?.outcome === 'passed', `${quoted(SAME_ON_BOTH)}'s check ran and passed on the result and on the reference: ${JSON.stringify(dropped)}`);
  const plain = await w.deep(['work', 'show', '--repo', w.checkout]);
  must(plain.stdout.split('\n').some((line) => line.includes(SAME_ON_BOTH) && line.includes(REASON)), `deep work show prints a line naming ${quoted(SAME_ON_BOTH)} with "${REASON}": ${plain.stdout.slice(-2000)}`);
}

test(named(1), async () => {
  const shop = await openShop({ proposes: PROPOSES });
  const run = await passOf(shop.w, await approveMatching(shop, '#100'));
  await judgeOnlyTheReproducedDifferenceIsProposed(shop.w, run);
  await judgeTheDropIsNamed(shop.w, run);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openShop({ proposes: PROPOSES, plant: PLANT });
  const plantedRun = await passOf(planted.w, await approveMatching(planted, '#100'));
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${PLANT})`, () => judgeOnlyTheReproducedDifferenceIsProposed(planted.w, plantedRun), [quoted(SAME_ON_BOTH), 'passed on the result']);
}, 150 * MIN);
