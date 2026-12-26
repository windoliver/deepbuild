import { expect, test } from 'vitest';
import { named } from './helpers.ts';
import { WorkRun } from './in-process.ts';

const LINKS_OF_1332: [number, number][] = [[100, 102], [100, 103], [101, 103], [102, 104], [103, 104], [101, 105], [104, 105]];
const SET_OF_1332 = [100, 101, 102, 103, 104, 105];
const ORDER_AT_THE_MERGE_BASE = [100, 101, 102, 103, 104, 105];

test(named(5), async () => {
  const run = await WorkRun.open(SET_OF_1332.map((n) => ({ n, blockedBy: LINKS_OF_1332.filter(([, d]) => d === n).map(([b]) => b) })), 2);
  await run.pass();
  expect(run.live(), '#100 and #101 name no paths and start side by side').toEqual([100, 101]);

  for (const n of ORDER_AT_THE_MERGE_BASE) {
    expect(run.live(), `#${n} is live, so its change can land; started so far: ${run.starts.map((s) => s.issue).join(', ')}`).toContain(n);
    await run.lands(n);
  }
  expect(run.starts.map((s) => s.issue)).toEqual(ORDER_AT_THE_MERGE_BASE);
}, 300_000);
