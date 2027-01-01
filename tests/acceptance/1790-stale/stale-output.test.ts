import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSET_IDS } from '../1790/fixture.ts';
import {
  CLEAN, CRITERIA, READS_BACK_ONLY, TIMEOUT, completedFailures, inputFailures, madeFromFailures, noFileFailures, outputsMissed, sceneSwappedIn, staleFailures, stagesOf, useEvidence, useShows,
} from './helpers.ts';

const ID = CRITERIA.staleOutput;
const shows = useShows([CLEAN, READS_BACK_ONLY]);
const evidence = useEvidence();

describe(`${ID} an output whose source asset the revision holds under another hash is stale`, () => {
  it(`${ID} the stub job's mesh lists 1 made_from entry, and a revision that swaps its source gives exactly 1 derived_stale naming the output, the input and both hashes, and its export writes 0 files`, () => {
    const { played, before, after, first, swapped } = sceneSwappedIn(join(evidence(), 'clean'));
    const [shown, stale] = stagesOf(shows.bin(CLEAN), played, [['closure.scene as first shown', first], ['closure.scene with its source mesh swapped', swapped]]);
    expect(completedFailures(shown!), 'closure.scene exports before its source is swapped').toEqual([]);
    expect([
      ...madeFromFailures(shown!, played, { name: ASSET_IDS.source, sha256: before }),
      ...staleFailures(stale!, played, [ASSET_IDS.made]),
      ...inputFailures(stale!, { name: ASSET_IDS.source, was: before, now: after }),
      ...noFileFailures(stale!),
    ]).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted check that tests only that every listed entry reads back whole completes the export and fails, naming the output`, () => {
    const bin = shows.bin(READS_BACK_ONLY);
    const { played, first, swapped } = sceneSwappedIn(join(evidence(), 'planted'));
    const [, stale] = stagesOf(bin, played, [['closure.scene as first shown', first], ['closure.scene with its source mesh swapped', swapped]]);
    expect(completedFailures(stale!), 'the planted check lets the stale export complete').toEqual([]);
    expect(outputsMissed(stale!, played, [ASSET_IDS.made]), 'the outputs the planted check misses').toEqual([ASSET_IDS.made]);
  }, TIMEOUT);
});
