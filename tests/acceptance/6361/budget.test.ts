import { test } from 'vitest';
import { CRITERION, gated, ISSUE, load, MIN, must, ONE, openRun, startOf, withinBudget } from './helpers.ts';

const BUDGET_MS = 2000;

test(CRITERION[5], async (ctx) => {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: a start's time counts only on the reference Mac, not on ${process.platform}`);
  const { run, w, door } = await openRun({ issues: 1, scope: ONE, plan: gated(ISSUE) });
  const loadBefore = load();
  await run.approve();
  const start = await startOf(run, ISSUE, 10 * MIN);
  must(start !== undefined, `#${ISSUE} never started: ${w.hub.stderr().slice(-600)}`);
  const calls = door.uploadPack().filter((c) => c.ended > 0 && c.at <= start.ts);
  must(door.fetches().some((c) => c.at <= start.ts), `no fetch reached the forge before #${ISSUE} started, so the time a fetch adds to a start was never measured: ${door.shown()}`);
  const added = Math.max(...calls.map((c) => c.ended)) - Math.min(...calls.map((c) => c.at));
  withinBudget(ctx, added, BUDGET_MS, `the fetch before #${ISSUE}'s start with nothing new on the forge (${door.shown(calls)})`, Math.max(loadBefore, load()));
}, 30 * MIN);
