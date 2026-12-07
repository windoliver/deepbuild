import { describe, expect, it } from 'vitest';
import { AC, SEED, SIXTEEN_36_72, allText, bandBot, bandInput, failuresWith, firstN, replicaReaching, runPlaytest, runSeed, runsPlayed, sha256 } from './helpers.ts';

describe(`${AC[6]} an added run is a run like any other`, () => {
  it(`${AC[6]} the first criterion's check counts 80 runs, each with its seed, track, outcome and replay in the evidence`, async () => {
    const replica = replicaReaching(SIXTEEN_36_72);
    const result = await runPlaytest(bandInput(bandBot([0.3, 0.8])), replica.play);
    expect(result.testsRun).toBe(80);
    expect(result.runs.length).toBe(80);
    for (const i of firstN(80)) {
      const seed = runSeed(SEED, i);
      const run = result.runs.find((r) => r.seed === seed);
      expect(run, `run ${i} with seed ${seed} is listed`).toBeDefined();
      expect(run!.track, `run ${i}'s track`).toBe(sha256(`track ${seed}`));
      expect(result.evidence, `run ${i}'s track is in the evidence`).toContain(run!.track);
      expect(run!.replay, `run ${i}'s replay`).toMatch(/^[0-9a-f]{64}$/);
      expect(result.evidence, `run ${i}'s replay is in the evidence`).toContain(run!.replay);
      expect(run!.outcome.kind, `run ${i}'s outcome`).toBe(SIXTEEN_36_72(i) ? 'reached' : 'ended');
    }
  });

  it(`${AC[6]} an always rule broken only in run 57 fails the check, naming that run`, async () => {
    const replica = replicaReaching(SIXTEEN_36_72, { healthDropsIn: 57 });
    const result = await runPlaytest(bandInput(bandBot([0.3, 0.8]), { always: [{ name: 'alive', when: 'health > 0' }] }), replica.play);
    expect(runsPlayed(replica)).toEqual(firstN(80));
    expect(result.outcome, allText(result)).toBe('failed');
    const always = failuresWith(result, 'playtest.always');
    expect(always.length, allText(result)).toBe(1);
    expect(`${always[0]!.test} ${always[0]!.message}`).toMatch(/\brun 57\b/);
  });
});
