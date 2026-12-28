import { test } from 'vitest';
import {
  approveRun, claimsOn, CRITERION, holdBothCheckSlots, judgeCarriedClaim, judgedPass, judgeOpenPulls, MIN, moveMainByAnEmptyCommit, openShop, PLANTED_ISSUE,
  readFirstPasses, runsFor, shown, stepHubClock, waitingSince, waitUntil, WAITED_MIN,
} from './helpers.ts';

test(CRITERION[4], async () => {
  const w = await openShop();
  const first = await judgeOpenPulls(w);
  const ran = (await w.events()).find((e) => e.kind === 'run.started');
  if (!judgedPass(first) || !ran) throw Error(`BLOCKED: #${PLANTED_ISSUE}'s PR did not pass its first judgement on a run of its check: ${shown(first)}`);
  const taskRef = (await w.events()).find((e) => e.kind === 'claim.made' && `claim:${e.id}` === ran.data.claim)?.data.task_ref;

  await moveMainByAnEmptyCommit(w);
  const second = await judgeOpenPulls(w);
  const carriedFor = claimsOn(await w.events(), taskRef)[1];
  if (!judgedPass(second) || !carriedFor || runsFor(await w.events(), carriedFor).length) {
    throw Error(`BLOCKED: #${PLANTED_ISSUE}'s PR judged again on main moved by an empty commit did not pass on its check's carried result alone: ${carriedFor ?? 'no second claim'}, ${shown(second)}`);
  }

  await holdBothCheckSlots(w);
  await moveMainByAnEmptyCommit(w);
  let judged = false;
  void judgeOpenPulls(w).then(() => { judged = true; });
  const claim = await waitUntil(async () => claimsOn(await w.events(), taskRef)[2], 5 * MIN);
  if (!claim) throw Error(`BLOCKED: #${PLANTED_ISSUE}'s PR judged a third time made no claim within 5 min`);
  await waitUntil(async () => judged || waitingSince(await w.events(), claim) !== undefined, 3 * MIN);
  await stepHubClock(w, WAITED_MIN * MIN);

  const { ask } = await approveRun(w);
  judgeCarriedClaim(await readFirstPasses(w, ask), ask, claim, carriedFor);
}, 30 * MIN);
