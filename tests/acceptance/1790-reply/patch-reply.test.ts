import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSET_IDS } from '../1790/fixture.ts';
import { MOVE_IMAGE } from '../1790-listing-name/helpers.ts';
import {
  CLEAN, CRITERIA, READS_BACK_ONLY, TIMEOUT, patchOn, sceneSwappedIn, staleInReplies, staleRow, useEvidence, useShows, wholeRevision,
} from './helpers.ts';

const ID = CRITERIA.staleOutput;
const shows = useShows([CLEAN, READS_BACK_ONLY]);
const evidence = useEvidence();

describe(`${ID} deep_show's reply lists each job to run again`, () => {
  it(`${ID} in closure.scene the reply lists no job before the swap, 1 job after it, by the output's asset ID and its own made_by record, and still that 1 in the reply of a patch that only moves an item`, () => {
    const root = join(evidence(), 'clean');
    const { played, first, swapped } = sceneSwappedIn(root);
    const [before, after, moved] = staleInReplies(shows.bin(CLEAN), root, played, [
      wholeRevision('closure.scene as first shown', first),
      wholeRevision('closure.scene with its source mesh swapped', swapped),
      patchOn('a patch that moves an image of the swapped closure.scene', played.doc, 2, MOVE_IMAGE),
    ]);
    const toRun = [staleRow(swapped, ASSET_IDS.made)];
    expect({ before, after, moved }, 'the stale list of each reply').toEqual({ before: [], after: toRun, moved: toRun });
  }, TIMEOUT);

  it(`${ID} a planted check that tests only that every listed entry reads back whole answers the swap with no job and fails, missing the output`, () => {
    const bin = shows.bin(READS_BACK_ONLY);
    const root = join(evidence(), 'planted');
    const { played, first, swapped } = sceneSwappedIn(root);
    const [, after] = staleInReplies(bin, root, played, [
      wholeRevision('closure.scene as first shown', first), wholeRevision('closure.scene with its source mesh swapped', swapped),
    ]);
    expect(after, 'the stale list of the planted check after the swap').toEqual([]);
  }, TIMEOUT);
});
