import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHAIN_IDS } from './fixture.ts';
import {
  CLEAN, CRITERIA, DIRECT_INPUTS_ONLY, TIMEOUT, chainSwappedIn, completedFailures, outputsMissed, staleFailures, staleOutputs, stagesOf, useEvidence, useShows,
} from './helpers.ts';

const ID = CRITERIA.chain;
const [FIRST, SECOND, THIRD] = CHAIN_IDS.outputs;
const shows = useShows([CLEAN, DIRECT_INPUTS_ONLY]);
const evidence = useEvidence();

describe(`${ID} an output made from a stale output is stale too`, () => {
  it(`${ID} in closure.chain swapping the first source makes 3 outputs stale, 2 after the first job's new output has entered the document, and 0 after all three, when the export completes`, () => {
    const { played, revisions } = chainSwappedIn(join(evidence(), 'clean'));
    const [shown, swapped, afterFirst, , afterThird] = stagesOf(shows.bin(CLEAN), played, revisions);
    expect([
      ...staleFailures(shown!, played, []),
      ...staleFailures(swapped!, played, [FIRST, SECOND, THIRD]),
      ...staleFailures(afterFirst!, played, [SECOND, THIRD]),
      ...staleFailures(afterThird!, played, []),
      ...completedFailures(afterThird!),
    ]).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted check that compares only an output's direct inputs lists 1 after the swap and fails, naming the 2 it missed`, () => {
    const bin = shows.bin(DIRECT_INPUTS_ONLY);
    const { played, revisions } = chainSwappedIn(join(evidence(), 'planted'));
    const [, swapped] = stagesOf(bin, played, revisions.slice(0, 2));
    expect(staleOutputs(swapped!, played), 'the outputs the planted check lists after the swap').toEqual([FIRST]);
    expect(outputsMissed(swapped!, played, [FIRST, SECOND, THIRD]), 'the outputs the planted check misses').toEqual([SECOND, THIRD]);
  }, TIMEOUT);
});
