import { describe, expect, it } from 'vitest';
import { boundOf, FOUR_AT_ONCE, judgeInTurn, mazeInput, mostHeld, openStage, shown, type Plant } from './helpers.ts';

async function twoSessions(plant?: Plant) {
  const stage = await openStage(FOUR_AT_ONCE, { sessions: 2, ...(plant ? { plant } : {}) });
  const results = await Promise.all([stage.playtest(0, mazeInput()), stage.playtest(1, mazeInput())]);
  return { stage, results };
}

describe('#5877 AC4 two sessions that each ask for twenty share the bound, granted in turn', () => {
  it('neither session waits longer than one run\'s turn while the other holds a replica, and together they never pass the bound', async () => {
    const { stage, results } = await twoSessions();
    for (const [i, r] of results.entries()) expect(r.testsRun, `session ${i} plays its twenty runs: ${shown(r as never)}`).toBe(20);
    expect(mostHeld(stage.steps, stage.replicaKind), 'the two sessions together hold at most the bound').toBeLessThanOrEqual(boundOf(FOUR_AT_ONCE));
    judgeInTurn(stage.steps, stage.replicaKind, boundOf(FOUR_AT_ONCE));
  }, 3_600_000);

  it('a planted lease that grants one session every replica fails, naming the wait', async () => {
    const { stage } = await twoSessions('grants-one-session-every-replica');
    expect(() => judgeInTurn(stage.steps, stage.replicaKind, boundOf(FOUR_AT_ONCE))).toThrow(/session 1 waited while session 0 was granted \d+ replicas/);
  }, 3_600_000);
});
