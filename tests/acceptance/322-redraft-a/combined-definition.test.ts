import { afterEach, expect, test } from 'vitest';
import { cleanup } from '../322/helpers.ts';
import { AUTH, BOUND, BROKEN, DONE, INHERITED, R1, R1_CHECK, TEST_MS, UNDONE, UNIT, begin, draftOf, judgedOnce, lockOf, openShop, openedTask, stopNow, unsettled } from './world.ts';

afterEach(cleanup);

test("#322.141e3358 every claim is judged on the repo's spec and the task's definition together, FAIL from either before BLOCKED and BLOCKED before PASS", async () => {
  const shop = await openShop({ drafts: [draftOf([R1()])], spec: [UNIT, INHERITED] });
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  await lockOf(shop, task);

  const judge = async (expected: { runs: Record<string, string>; outcome: string }) => {
    const { claim } = await stopNow(shop, s, task);
    const ended = (runs: Record<string, string>) => Object.keys(expected.runs).every((check) => runs[check] !== undefined && runs[check] !== 'running');
    const { runs, outcome, text } = await judgedOnce(shop, claim, (j) => ended(j.runs) && j.outcome === expected.outcome);
    if (Object.values(runs).includes('running')) throw unsettled(`the claim's checks must end: ${text}`);
    expect({ runs, outcome }, `the claim's verdict must combine the spec's checks and the definition's in the stated order: ${text}`).toEqual(expected);
  };

  await s.edit(AUTH, BOUND(0), BOUND(1));
  await judge({ runs: { [R1_CHECK]: 'failed', [UNIT]: 'passed', [INHERITED]: 'failed' }, outcome: 'FAIL' });

  await s.edit(AUTH, UNDONE, DONE);
  await s.edit(AUTH, BOUND(1), BROKEN(1));
  await judge({ runs: { [R1_CHECK]: 'passed', [UNIT]: 'failed', [INHERITED]: 'failed' }, outcome: 'FAIL' });

  await s.edit(AUTH, BROKEN(1), BOUND(2));
  await judge({ runs: { [R1_CHECK]: 'passed', [UNIT]: 'passed', [INHERITED]: 'failed' }, outcome: 'BLOCKED' });
}, TEST_MS);
