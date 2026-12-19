import { describe, expect, it } from 'vitest';
import { MACHINE, TIMEOUT, atOnceOf, differingRuns, openStage, platformerInput, playtest, replicaBound, shown, twentyRunsJudged } from './helpers.ts';

describe('a machine with four performance cores', () => {
  it('the replica lease grants two on four performance cores and never under one', async () => {
    expect(await replicaBound(MACHINE.fourPerformanceCores)).toBe(2);
    expect(await replicaBound({ cores: 2, freeMb: 64_000 })).toBe(1);
    expect(await replicaBound({ cores: 22, freeMb: 100 })).toBe(1);
  });

  it('twenty runs at the two granted equal the twenty-at-once results by hash', async () => {
    const two = await openStage(MACHINE.fourPerformanceCores);
    const r2 = await playtest(two, await platformerInput());
    expect(atOnceOf(r2), shown(r2)).toBe(2);
    expect(two.most).toBe(2);
    twentyRunsJudged(r2);
    const twenty = await openStage(MACHINE.twenty);
    const r20 = await playtest(twenty, await platformerInput());
    expect(atOnceOf(r20), shown(r20)).toBe(20);
    expect(differingRuns(r2, r20)).toEqual([]);
  }, TIMEOUT);
});
