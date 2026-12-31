import { test } from 'vitest';
import { busyCheckout, CRITERION, digests, gated, ISSUE, MIN, must, ONE, openRun, PARTS, pushAhead, SECOND, startOf } from './helpers.ts';

test(CRITERION[2], async () => {
  const { run, w } = await openRun({ issues: 1, scope: ONE, plan: gated(ISSUE) });
  await busyCheckout(w);
  await pushAhead(w, 'ahead');
  const before = await digests(w);
  await run.approve();
  const start = await startOf(run, ISSUE, 10 * MIN);
  must(start !== undefined, `#${ISSUE} never started: ${w.hub.stderr().slice(-600)}`);
  await run.stepToNextForgeRead(SECOND);
  const after = await digests(w);
  const moved = PARTS.filter((part) => before[part] !== after[part]);
  must(moved.length === 0, `the checkout moved while #${ISSUE} started: ${moved.map((part) => `${part} (${before[part]} before, ${after[part]} after)`).join(', ')}`);
}, 30 * MIN);
