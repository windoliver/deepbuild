import { describe, expect, it } from 'vitest';
import { GAP_COURSE, PLENTY_MB, REPLICA_MB, RUNS, TIMEOUT, differences, leaseEvents, mostHeld, openSession, openStage, playtestOf, runPlaytest, shownResult, valuesBySeed, type Machine, type Planted, type Ran } from './stage.ts';

const ONE: Machine = { cores: 22, freeMb: REPLICA_MB };
const FOUR: Machine = { cores: 22, freeMb: 4 * REPLICA_MB };
const TWENTY: Machine = { cores: 22, freeMb: 20 * REPLICA_MB };
const FOUR_CORES: Machine = { cores: 4, freeMb: PLENTY_MB };

async function playedAt(machine: Machine, atOnce: number, plant?: Planted): Promise<Ran> {
  const s = await openStage(machine);
  await openSession(s, 'a', plant ? { plant } : {});
  const result = await runPlaytest(s, 'a', await playtestOf(GAP_COURSE));
  expect(result.testsRun, `twenty runs are played: ${shownResult(result)}`).toBe(RUNS);
  expect((result as Record<string, unknown>)['at_once'], `the result names ${atOnce} at once: ${shownResult(result)}`).toBe(atOnce);
  expect(mostHeld(await leaseEvents(s), 'replica'), `${atOnce} replicas are held at once at most, and at some point`).toBe(atOnce);
  return { result, values: valuesBySeed(s, 'a') };
}

let twenty: Promise<Ran> | undefined;
const twentyAtOnce = (): Promise<Ran> => (twenty ??= playedAt(TWENTY, 20));

describe('twenty runs give the same tracks, outcomes, values and replays at one, four and twenty at once', () => {
  it('one, four and twenty at once give the same twenty runs by hash', async () => {
    const one = await playedAt(ONE, 1);
    const four = await playedAt(FOUR, 4);
    const all = await twentyAtOnce();
    expect([...differences(one, four, 'four at once'), ...differences(one, all, 'twenty at once')]).toEqual([]);
  }, TIMEOUT);

  it('a planted run that seeds from its replica index gives another track at twenty and fails naming the run', async () => {
    const one = await playedAt(ONE, 1);
    const planted = await playedAt(TWENTY, 20, 'seeds-from-replica-index');
    const found = differences(one, planted, 'twenty at once');
    expect(found.length, 'the planted run differs at twenty at once').toBeGreaterThan(0);
    expect(found.join(' | ')).toMatch(/bot \d+ run \d+ has another track/);
  }, TIMEOUT);
});

describe('on a machine with four performance cores the lease grants two', () => {
  it('four cores grant two at once, and every result equals the twenty-at-once results by hash', async () => {
    const two = await playedAt(FOUR_CORES, 2);
    expect(differences(await twentyAtOnce(), two, 'two at once on four cores')).toEqual([]);
  }, TIMEOUT);
});
