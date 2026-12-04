import { describe, expect, it } from 'vitest';
import { AC, BOT, SIXTEEN_36_72, allText, bandInput, firstN, mergeBaseRunPlaytest, replicaReaching, runPlaytest, runsPlayed, sha256 } from './helpers.ts';

describe(`${AC[7]} a check with no share plays the runs it plays today`, () => {
  it(`${AC[7]} a check with no share plays 20 runs and its evidence equals the merge base's by hash`, async () => {
    const replica = replicaReaching(SIXTEEN_36_72);
    const result = await runPlaytest(bandInput(BOT), replica.play);
    expect(runsPlayed(replica)).toEqual(firstN(20));
    expect(result.testsRun, allText(result)).toBe(20);
    const base = await (await mergeBaseRunPlaytest())(bandInput(BOT), replicaReaching(SIXTEEN_36_72).play);
    console.log(`evidence by hash: here ${sha256(JSON.stringify(result.evidence))}, merge base ${sha256(JSON.stringify(base.evidence))}`);
    expect(sha256(JSON.stringify(result.evidence))).toBe(sha256(JSON.stringify(base.evidence)));
  });
});
