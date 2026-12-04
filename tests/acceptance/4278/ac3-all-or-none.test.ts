import { describe, expect, it } from 'vitest';
import { AC, allText, band, bandBot, bandInput, counted, failuresWith, firstN, interval, replicaReaching, runPlaytest, runsPlayed } from './helpers.ts';

describe(`${AC[3]} a share whose whole interval lies outside the band fails at its first look`, () => {
  it(`${AC[3]} 20 of 20 against [0.3, 0.8] fails playtest.band at 20 runs, interval 0.839 to 1, and plays no more`, async () => {
    const replica = replicaReaching(() => true);
    const result = await runPlaytest(bandInput(bandBot([0.3, 0.8])), replica.play);
    expect(runsPlayed(replica)).toEqual(firstN(20));
    expect(result.testsRun).toBe(20);
    const bands = failuresWith(result, 'playtest.band');
    expect(bands.length, allText(result)).toBe(1);
    expect(bands[0]!.message).toMatch(counted(20, 20));
    expect(bands[0]!.message).toMatch(interval('0.839', '1'));
    expect(bands[0]!.message).toMatch(band('0.3', '0.8'));
  });

  it(`${AC[3]} 0 of 20 against [0.3, 0.8] fails playtest.band at 20 runs, interval 0 to 0.161, and plays no more`, async () => {
    const replica = replicaReaching(() => false);
    const result = await runPlaytest(bandInput(bandBot([0.3, 0.8])), replica.play);
    expect(runsPlayed(replica)).toEqual(firstN(20));
    expect(result.testsRun).toBe(20);
    const bands = failuresWith(result, 'playtest.band');
    expect(bands.length, allText(result)).toBe(1);
    expect(bands[0]!.message).toMatch(counted(0, 20));
    expect(bands[0]!.message).toMatch(interval('0', '0.161'));
    expect(bands[0]!.message).toMatch(band('0.3', '0.8'));
  });
});
