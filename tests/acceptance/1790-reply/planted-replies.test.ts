import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSET_IDS } from '../1790/fixture.ts';
import { CHAIN_IDS } from '../1790-stale/fixture.ts';
import {
  CRITERIA, DIRECT_INPUTS_ONLY, STORES_STALE_FLAG, TIMEOUT, chainSwappedIn, sceneSwappedIn, staleInReplies, staleRow, useEvidence, useShows, wholeRevision,
} from './helpers.ts';

const shows = useShows([DIRECT_INPUTS_ONLY, STORES_STALE_FLAG]);
const evidence = useEvidence();

describe('the replies of the planted checks', () => {
  it(`${CRITERIA.chain} a planted check that compares only an output's direct inputs lists 1 job in the reply to closure.chain's swap and fails, missing the 2 after it`, () => {
    const root = join(evidence(), 'chain');
    const { played, revisions } = chainSwappedIn(root);
    const [first, swapped] = revisions;
    const [, after] = staleInReplies(shows.bin(DIRECT_INPUTS_ONLY), root, played, [wholeRevision(...first!), wholeRevision(...swapped!)]);
    expect(after, 'the stale list of the planted check after the swap').toEqual([staleRow(swapped![1], CHAIN_IDS.outputs[0])]);
  }, TIMEOUT);

  it(`${CRITERIA.swappedBack} a planted check that stores a stale flag when the swap lands still lists 1 job in the reply that puts closure.scene's first bytes back and fails, naming the entry`, () => {
    const root = join(evidence(), 'scene');
    const { played, first, swapped } = sceneSwappedIn(root);
    const [, , back] = staleInReplies(shows.bin(STORES_STALE_FLAG), root, played, [
      wholeRevision('closure.scene as first shown', first), wholeRevision('closure.scene with its source mesh swapped', swapped), wholeRevision('closure.scene with the first bytes swapped back', first),
    ]);
    expect(back, 'the stale list of the planted check with the first bytes back').toEqual([staleRow(first, ASSET_IDS.made)]);
  }, TIMEOUT);
});
