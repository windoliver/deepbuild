import { describe, expect, it } from 'vitest';
import { AC, SIXTEEN_36_72, allText, band, bandBot, bandInput, counted, failuresWith, firstN, mergeBaseRunPlaytest, replicaReaching, runPlaytest, runsPlayed, show } from './helpers.ts';

function intervalsAtThreeDecimals(message: string): [number, number][] {
  const pairs = message.matchAll(/(?<![\d.])(\d\.\d{3})(?![\d.])(?=\D{1,8}(?<![\d.])(\d\.\d{3})(?![\d.]))/g);
  return [...pairs].map((m) => [Math.round(Number(m[1]) * 1000), Math.round(Number(m[2]) * 1000)]);
}

const namesIntervalWithinAThousandthOf = (lo: number, hi: number) => (message: string): boolean =>
  intervalsAtThreeDecimals(message).some(([a, b]) => Math.abs(a - lo) <= 1 && Math.abs(b - hi) <= 1);

describe(`${AC[1]} a band read with its error fails a share that its runs tell from the band`, () => {
  it(`${AC[1]} 16 of 20, 36 of 40 and 72 of 80 against [0.3, 0.8] fails playtest.band at 80 runs naming 72 of 80 and the interval 0.815 to 0.949 to within 0.001 at three decimals`, async () => {
    const replica = replicaReaching(SIXTEEN_36_72);
    const result = await runPlaytest(bandInput(bandBot([0.3, 0.8])), replica.play);
    expect(runsPlayed(replica), `the bot plays runs 0 to 79: ${show(runsPlayed(replica))}`).toEqual(firstN(80));
    expect(result.testsRun).toBe(80);
    expect(result.outcome, allText(result)).toBe('failed');
    const bands = failuresWith(result, 'playtest.band');
    expect(bands.length, `one playtest.band failure: ${allText(result)}`).toBe(1);
    const message = bands[0]!.message;
    expect(message).toMatch(counted(72, 80));
    expect(namesIntervalWithinAThousandthOf(815, 949)(message), `names an interval within 0.001 of 0.815 to 0.949 at three decimals: ${message}`).toBe(true);
    expect(message).toMatch(band('0.3', '0.8'));
  });

  it(`${AC[1]} the merge base passes the same fixture at 20 runs with a share of 0.8`, async () => {
    const base = await mergeBaseRunPlaytest();
    const replica = replicaReaching(SIXTEEN_36_72);
    const result = await base(bandInput(bandBot([0.3, 0.8])), replica.play);
    console.log(`merge base: ${result.outcome}, testsRun ${result.testsRun}, runs played ${runsPlayed(replica).length}, 16 of 20 reached won, share ${16 / 20}`);
    expect(result.outcome, allText(result)).toBe('passed');
    expect(result.testsRun).toBe(20);
    expect(runsPlayed(replica)).toEqual(firstN(20));
    expect(result.runs.filter((r) => r.outcome.kind === 'reached').length / result.runs.length).toBe(0.8);
  });
});
