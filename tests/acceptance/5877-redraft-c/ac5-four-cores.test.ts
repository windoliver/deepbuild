import { describe, expect, it } from 'vitest';
import { FOUR_PERFORMANCE_CORES, judgeEqualRuns, mazeInput, mostHeld, openStage, shown, TWENTY_AT_ONCE } from './helpers.ts';

describe('#5877 AC5 on a machine with four performance cores the lease grants two', () => {
  it('four performance cores grant two at once, and every result equals the twenty-at-once results by hash', async () => {
    const four = await openStage(FOUR_PERFORMANCE_CORES);
    const r = await four.playtest(0, mazeInput());
    expect(r.at_once, `four performance cores less two grant two: ${shown(r as never)}`).toBe(2);
    expect(mostHeld(four.steps, four.replicaKind), 'no more than two replicas were held at once').toBe(2);
    const twenty = await (await openStage(TWENTY_AT_ONCE)).playtest(0, mazeInput());
    expect(twenty.at_once, `the raised bound grants twenty: ${shown(twenty as never)}`).toBe(20);
    judgeEqualRuns(twenty, r, 2);
  }, 3_600_000);
});
