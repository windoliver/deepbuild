import { expect, test } from 'vitest';
import { CRITERION, FIRST_SETTLED_MS, judge, syntheticRuns } from './cold-start.ts';

const QUIET = [4000, 4000, 4000, 4000, 4000];

test(`${CRITERION} the cold start's judge holds five runs that each left cores idle to ${FIRST_SETTLED_MS} ms, whatever the one-minute load reads`, () => {
  const within = judge(syntheticRuns({ ms: [240, 250, 245, 255, 250], idle: QUIET, load: 400 }));
  expect(within.targets.first_settled_ms?.limit, JSON.stringify(within)).toBe(FIRST_SETTLED_MS);
  expect(within.status, `five runs within ${FIRST_SETTLED_MS} ms on idle cores pass at a load of 400: ${JSON.stringify(within)}`).toBe('PASS');

  const over = judge(syntheticRuns({ ms: [400, 401, 402, 400, 401], idle: QUIET, load: 0.5 }));
  expect(over.status, `five runs well over ${FIRST_SETTLED_MS} ms on idle cores fail: ${JSON.stringify(over)}`).toBe('FAIL');
  expect(over.targets.first_settled_ms?.reason ?? '', JSON.stringify(over)).toContain(`first_settled_ms over ${FIRST_SETTLED_MS}`);
});

test(`${CRITERION} the cold start's judge reads a run that left under one core idle, or whose cores weren't read, as INCONCLUSIVE however low the load`, () => {
  const loaded = judge(syntheticRuns({ ms: [240, 250, 245, 255, 250], idle: [4000, 4000, 500, 4000, 4000], load: 0.5 }));
  expect(loaded.status, `a run with half a core idle is loaded at a load of 0.5: ${JSON.stringify(loaded)}`).toBe('INCONCLUSIVE');
  expect(loaded.targets.first_settled_ms?.reason ?? '', JSON.stringify(loaded)).toMatch(/run 3\b[^;]*\bidle/);

  const unread = judge(syntheticRuns({ ms: [240, 250, 245, 255, 250], idle: [4000, null, 4000, 4000, 4000], load: 0.5 }));
  expect(unread.status, `a run whose idle cores weren't read is never unloaded: ${JSON.stringify(unread)}`).toBe('INCONCLUSIVE');
  expect(unread.targets.first_settled_ms?.reason ?? '', JSON.stringify(unread)).toContain("cores weren't read");
});
