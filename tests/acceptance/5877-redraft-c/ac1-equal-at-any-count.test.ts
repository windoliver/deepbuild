import { describe, expect, it } from 'vitest';
import { differingRuns, FOUR_AT_ONCE, judgeEqualRuns, mazeInput, ONE_AT_ONCE, openStage, shown, TWENTY_AT_ONCE, type Machine, type Plant, type Result } from './helpers.ts';

const played = new Map<string, Promise<Result>>();
function playedAt(machine: Machine, plant?: Plant): Promise<Result> {
  const key = JSON.stringify([machine, plant ?? null]);
  if (!played.has(key)) played.set(key, openStage(machine, plant ? { plant } : {}).then((s) => s.playtest(0, mazeInput())));
  return played.get(key)!;
}

describe('#5877 AC1 twenty runs give the same tracks, outcomes and replay hashes at one, four and twenty at once', () => {
  it('the playtest is granted one, four and, with the bound raised to twenty for the test alone, twenty at once, and its result says so', async () => {
    for (const [machine, count] of [[ONE_AT_ONCE, 1], [FOUR_AT_ONCE, 4], [TWENTY_AT_ONCE, 20]] as const) {
      const r = await playedAt(machine);
      expect(r.at_once, `a machine of ${machine.cores} performance cores and ${machine.freeMb} MB free grants ${count} at once: ${shown(r as never)}`).toBe(count);
    }
  }, 3_600_000);

  it('four and twenty at once give the twenty tracks, outcomes and replay hashes one at once gives', async () => {
    const one = await playedAt(ONE_AT_ONCE);
    expect(one.testsRun, `one at once plays the twenty runs: ${shown(one as never)}`).toBe(20);
    judgeEqualRuns(one, await playedAt(FOUR_AT_ONCE), 4);
    judgeEqualRuns(one, await playedAt(TWENTY_AT_ONCE), 20);
  }, 3_600_000);

  it('a planted run that seeds from its replica\'s index gives another track at twenty and fails, naming the run', async () => {
    const one = await playedAt(ONE_AT_ONCE);
    const planted = await playedAt(TWENTY_AT_ONCE, 'seeds-from-replica-index');
    expect(differingRuns(one, planted).length, 'the planted replica changes some run\'s track at twenty at once').toBeGreaterThan(0);
    expect(() => judgeEqualRuns(one, planted, 20)).toThrow(/bot 0 run \d+/);
  }, 3_600_000);
});
