import { test } from 'vitest';
import { CRITERION, gated, ISSUE, MIN, must, ONE, openRun, pushAhead, startOf } from './helpers.ts';

test(CRITERION[1], async () => {
  const { run, w, stale } = await openRun({ issues: 1, scope: ONE, plan: gated(ISSUE) });
  const ahead = await pushAhead(w, 'ahead');
  await run.approve();
  const start = await startOf(run, ISSUE, 10 * MIN);
  must(start !== undefined, `#${ISSUE} never started: ${w.hub.stderr().slice(-600)}`);
  must(start.data.base === ahead, `#${ISSUE}'s start.started names ${String(start.data.base)} as its base, not the forge's main ${ahead}; the checkout's origin/main was ${stale}`);
}, 30 * MIN);
