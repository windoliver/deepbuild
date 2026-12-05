import { describe, expect, it } from 'vitest';
import {
  AC, BOT, allText, band, bandBot, bandInput, counted, failuresWith, firstN, interval, mergeBaseRunPlaytest, replicaReaching, runPlaytest, runsPlayed,
  type CheckResult, type Replica,
} from './helpers.ts';

const THREE_IN_FOUR = (i: number): boolean => i % 4 !== 3;

async function orderRuleWhoseThenNeverHappened(): Promise<CheckResult> {
  const replica = replicaReaching(THREE_IN_FOUR);
  return runPlaytest(bandInput(BOT, { order: [{ name: 'heals-after-win', first: 'won', then: 'health > 9' }] }), replica.play);
}

async function readsInconclusiveAt160(result: CheckResult, replica: Replica): Promise<void> {
  const order = await orderRuleWhoseThenNeverHappened();
  expect(order.outcome, `the order rule's own reading: ${allText(order)}`).not.toBe('passed');
  expect(runsPlayed(replica), 'runs 0 to 159 are played').toEqual(firstN(160));
  expect(result.testsRun).toBe(160);
  expect(result.outcome, `reads as an unhappened order rule does: ${allText(result)}`).toBe(order.outcome);
  expect(failuresWith(result, 'playtest.band'), 'never playtest.band').toEqual([]);
  const named = result.failures.filter((f) => counted(120, 160).test(f.message));
  expect(named.length, `a failure names 120 of 160: ${allText(result)}`).toBe(1);
  const message = named[0]!.message;
  expect(message).toMatch(/\bINCONCLUSIVE\b/);
  expect(message).toMatch(interval('0.678', '0.811'));
  expect(message).toMatch(band('0.3', '0.8'));
  expect(message).toMatch(/\bupper\b/i);
}

describe(`${AC[4]} a band still undecided at its last look reads INCONCLUSIVE`, () => {
  it(`${AC[4]} 15 of 20, 30 of 40, 60 of 80 and 120 of 160 reads INCONCLUSIVE at 160 runs naming 0.678 to 0.811 and the upper edge`, async () => {
    const replica = replicaReaching(THREE_IN_FOUR);
    const result = await runPlaytest(bandInput(bandBot([0.3, 0.8])), replica.play);
    await readsInconclusiveAt160(result, replica);
  });

  it(`${AC[4]} a planted check that reads the share alone passes it and fails this test`, async () => {
    const shareAlone = await mergeBaseRunPlaytest();
    const replica = replicaReaching(THREE_IN_FOUR);
    const result = await shareAlone(bandInput(bandBot([0.3, 0.8])), replica.play);
    expect(result.outcome, allText(result)).toBe('passed');
    await expect(readsInconclusiveAt160(result, replica)).rejects.toThrow();
  });
});
