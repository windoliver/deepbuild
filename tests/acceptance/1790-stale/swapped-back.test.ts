import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSET_IDS } from '../1790/fixture.ts';
import {
  CLEAN, CRITERIA, STORES_STALE_FLAG, TIMEOUT, completedFailures, resultFailures, sceneSwappedIn, staleFailures, staleOutputs, stagesOf, useEvidence, useShows, type SwappedScene,
} from './helpers.ts';

const ID = CRITERIA.swappedBack;
const shows = useShows([CLEAN, STORES_STALE_FLAG]);
const evidence = useEvidence();
const swappedAndBack = ({ first, swapped }: SwappedScene): Parameters<typeof stagesOf>[2] =>
  [['closure.scene as first shown', first], ['closure.scene with its source mesh swapped', swapped], ['closure.scene with the first bytes swapped back', first]];

describe(`${ID} the stale mark is worked out from the listing on every read`, () => {
  it(`${ID} in closure.scene swapping the first bytes back after the swap clears the mark, and the export completes`, () => {
    const world = sceneSwappedIn(join(evidence(), 'clean'));
    const [, stale, back] = stagesOf(shows.bin(CLEAN), world.played, swappedAndBack(world));
    expect([
      ...staleFailures(stale!, world.played, [ASSET_IDS.made]),
      ...staleFailures(back!, world.played, []),
      ...resultFailures(back!.row, 'PASS', 'document.closure with the first bytes swapped back'),
      ...completedFailures(back!),
    ]).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted check that stores a stale flag when the swap lands still reports 1 after the first bytes are back and fails, naming the entry`, () => {
    const bin = shows.bin(STORES_STALE_FLAG);
    const world = sceneSwappedIn(join(evidence(), 'planted'));
    const [, , back] = stagesOf(bin, world.played, swappedAndBack(world));
    expect(staleOutputs(back!, world.played), 'the entries the planted check still reports').toEqual([ASSET_IDS.made]);
  }, TIMEOUT);
});
