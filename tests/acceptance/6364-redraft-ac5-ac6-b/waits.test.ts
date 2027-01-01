import { test } from 'vitest';
import { approved, blocked, eightHours, judgeNothingRaised, MIN, named, rowReads, rowText, signIn, steppedWorld, windowUsed, type World } from './helpers.ts';

const ISSUE = 100;
const BLOCKER = 101;
const PLAN_WINDOW = /plan window/;
const BLOCKED_BY = new RegExp(`blocked by #${BLOCKER}`);

async function waitsOnlyFor(w: World, ask: string, says: RegExp, what: string): Promise<void> {
  if (!(await rowReads(w, ask, ISSUE, says))) blocked(`#${ISSUE}'s row under ${ask} never waited for ${what}: ${await rowText(w, ask, ISSUE)}`);
}

test(`${named(6)}: the plan window and the blocker`, async () => {
  const window = await steppedWorld([{}]);
  signIn(window);
  await windowUsed(window, 60);
  const atWindow = await approved(window, `work through #${ISSUE} with Claude Code, one at a time, up to 50% of each plan window`);
  await waitsOnlyFor(window, atWindow.ask, PLAN_WINDOW, 'its plan window');
  await eightHours(window, () => windowUsed(window, 60));
  await waitsOnlyFor(window, atWindow.ask, PLAN_WINDOW, 'its plan window, 8 hours on');
  await judgeNothingRaised(window, atWindow.ask, [ISSUE], atWindow.from, 'its plan window');

  const blocker = await steppedWorld([{ blockedBy: [BLOCKER] }, {}]);
  const atBlocker = await approved(blocker, `work through #${ISSUE} with Claude Code, one at a time`);
  await waitsOnlyFor(blocker, atBlocker.ask, BLOCKED_BY, `its blocker #${BLOCKER}`);
  await eightHours(blocker);
  await waitsOnlyFor(blocker, atBlocker.ask, BLOCKED_BY, `its blocker #${BLOCKER}, 8 hours on`);
  await judgeNothingRaised(blocker, atBlocker.ask, [ISSUE], atBlocker.from, `its blocker #${BLOCKER}`);
}, 40 * MIN);
