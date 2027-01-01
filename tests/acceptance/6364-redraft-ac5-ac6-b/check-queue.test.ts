import { test } from 'vitest';
import { claimWaitingForChecks, letWait, openShop, takeBothCheckSlots, WAITED_MIN } from '../5168-redraft-b/helpers.ts';
import { blocked, eightHours, judgeNothingRaised, MIN, named, rowReads, rowText, shown, type World } from './helpers.ts';

const ISSUE = 100;
const CHECK_QUEUE = /check queue/;

async function waitsOnlyForTheQueue(w: World, ask: string, when: string): Promise<void> {
  if (!(await rowReads(w, ask, ISSUE, CHECK_QUEUE))) blocked(`#${ISSUE}'s row under ${ask} did not wait for the check queue ${when}: ${await rowText(w, ask, ISSUE)}`);
}

test(`${named(6)}: the check queue`, async () => {
  const w = await openShop();
  const freeTheSlots = await takeBothCheckSlots(w);
  const waiting = await claimWaitingForChecks(w);
  const scope = `work through #${ISSUE} with Claude Code, one at a time, with claims waiting at most 5 min for checks`;
  const asked = await w.run(scope);
  if (asked.code !== 0) blocked(`deep work "${scope}" raised no approval: ${shown(asked)}`);
  await letWait(w, waiting.heldAt, WAITED_MIN * MIN);
  const { ask } = await w.approve(asked);
  const from = Math.max(0, ...(await w.events()).map((e) => e.log_pos));
  await waitsOnlyForTheQueue(w, ask, `once ${waiting.claim} had waited ${WAITED_MIN} min`);
  await eightHours(w);
  await waitsOnlyForTheQueue(w, ask, '8 hours on');
  await judgeNothingRaised(w, ask, [ISSUE], from, `the check queue, behind ${waiting.claim}`);
  freeTheSlots();
}, 50 * MIN);
