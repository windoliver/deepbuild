import { describe, expect, it } from 'vitest';
import { AC, allText, band, bandBot, bandInput, replicaReaching, runPlaytest, runsPlayed } from './helpers.ts';

const EVERY_OTHER = (i: number): boolean => i % 2 === 0;
const figure = (n: number): RegExp => new RegExp(`(?<![\\d.])${n}(?![\\d.])`);

describe(`${AC[5]} a band no count of its last look's runs could read inside is refused before any run`, () => {
  it(`${AC[5]} [0.45, 0.55] with the default runs is refused before any run, naming the band, 160 runs and 382`, async () => {
    const replica = replicaReaching(EVERY_OTHER);
    const result = await runPlaytest(bandInput(bandBot([0.45, 0.55])), replica.play);
    expect(runsPlayed(replica), 'no run is played').toEqual([]);
    expect(result.testsRun).toBe(0);
    expect(result.outcome).not.toBe('passed');
    const named = result.failures.filter((f) => band('0.45', '0.55').test(f.message) && figure(160).test(f.message) && figure(382).test(f.message));
    expect(named.length, `a failure names the band, 160 and 382: ${allText(result)}`).toBe(1);
  });

  it(`${AC[5]} [0.45, 0.55] with runs: 50, whose last look is 400 runs, is taken`, async () => {
    const replica = replicaReaching(EVERY_OTHER);
    const result = await runPlaytest({ ...bandInput(bandBot([0.45, 0.55])), runs: 50 }, replica.play);
    expect(runsPlayed(replica).length, allText(result)).toBeGreaterThan(0);
    expect(result.failures.filter((f) => /refused/i.test(f.message) || figure(382).test(f.message)), allText(result)).toEqual([]);
  });
});
