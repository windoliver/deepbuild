import { describe, expect, it } from 'vitest';
import { AC, allText, bandBot, bandInput, firstN, losing, replicaReaching, runPlaytest, runsPlayed, type CheckResult, type Replica } from './helpers.ts';

const ELEVEN_OF_20 = losing([1, 3, 5, 7, 9, 11, 13, 15, 17]);

function passesAt20AndPlaysNoMore(result: CheckResult, replica: Replica): void {
  expect(runsPlayed(replica), 'the count of runs played is 20').toEqual(firstN(20));
  expect(result.testsRun, 'testsRun counts 20 runs').toBe(20);
  expect(result.outcome, allText(result)).toBe('passed');
}

describe(`${AC[2]} a share whose whole interval lies in the band passes at its first look`, () => {
  it(`${AC[2]} 11 of 20 against [0.3, 0.8], interval 0.342 to 0.742, passes at 20 runs and plays no more`, async () => {
    const replica = replicaReaching(ELEVEN_OF_20);
    const result = await runPlaytest(bandInput(bandBot([0.3, 0.8])), replica.play);
    passesAt20AndPlaysNoMore(result, replica);
  });

  it(`${AC[2]} a planted check that plays 40 runs anyway fails by its count`, async () => {
    const replica = replicaReaching(ELEVEN_OF_20);
    const result = await runPlaytest({ ...bandInput(bandBot([0.3, 0.8])), runs: 40 }, replica.play);
    expect(() => passesAt20AndPlaysNoMore(result, replica)).toThrow(/count/);
  });
});
