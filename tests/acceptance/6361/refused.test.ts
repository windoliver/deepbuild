import { test } from 'vitest';
import { attemptStarted, CRITERION, gated, ISSUE, MIN, must, ONE, openRun, pushAhead, SECOND, timesIn, waitUntil } from './helpers.ts';

test(CRITERION[4], async () => {
  const { run, w, door } = await openRun({ issues: 1, scope: ONE, plan: gated(ISSUE) });
  await pushAhead(w, 'ahead');
  door.refuse = true;
  await run.approve();
  const tried = await waitUntil(() => door.refusals().length > 0, 5 * MIN);
  must(tried === true, `the run never asked the forge for main while it refused: ${door.shown()}; #${ISSUE} started: ${(await run.startOf(ISSUE)) !== undefined}`);

  let row = '';
  const named = await waitUntil(async () => {
    row = (await run.rowTexts()).get(ISSUE) ?? 'no row';
    const now = await run.now();
    return /fetch|503|unavailable/i.test(row) && timesIn(row, now).some((at) => at > now - 2 * MIN && at <= now + 6 * MIN);
  }, 3 * MIN, 2000);
  must(named === true, `#${ISSUE}'s row names the refused fetch and the next try: ${row}`);
  const events = await w.events();
  must((await run.startOf(ISSUE)) === undefined, `#${ISSUE} started though the forge refused the fetch: ${door.shown()}`);
  must(attemptStarted(events, ISSUE) === undefined, `an attempt was counted for #${ISSUE} though the forge refused the fetch: ${JSON.stringify(attemptStarted(events, ISSUE))}`);
  const trees = await run.worktreesAndBranches(ISSUE);
  must(trees.length === 0, `a worktree was made for #${ISSUE} though the forge refused the fetch: ${trees.join(', ')}`);

  const head = await pushAhead(w, 'newer');
  door.refuse = false;
  const start = await waitUntil(async () => {
    const found = await run.startOf(ISSUE);
    if (!found) await run.step(10 * SECOND);
    return found;
  }, 15 * MIN, 2000);
  must(start !== undefined, `#${ISSUE} never started once the forge answered: ${door.shown()}; its row: ${(await run.rowTexts()).get(ISSUE) ?? 'no row'}`);
  must(start.data.base === head, `#${ISSUE} started on ${String(start.data.base)}, not the forge's new head ${head}`);
  const attempt = await waitUntil(async () => attemptStarted(await w.events(), ISSUE), 2 * MIN);
  must(attempt?.attempt === 1, `#${ISSUE} starts as attempt 1: ${JSON.stringify(attempt)}`);
}, 45 * MIN);
