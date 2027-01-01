import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLEAN, CRITERIA, LISTER_FOLLOWS_NOTHING, LISTER_LISTS, LISTER_MISSES, OWN_LISTING, TIMEOUT, listingFailures, missedByLister, readClosure,
  resultFailures, unnamedBy, useEvidence, useShows, worldIn,
} from './helpers.ts';

const ID = CRITERIA.listing;
const shows = useShows([CLEAN, LISTER_FOLLOWS_NOTHING]);
const evidence = useEvidence();

describe(`${ID} closure.scene at revision 1 lists exactly the 16 entries the revision needs`, () => {
  it(`${ID} the listing holds 12 assets of 1 MiB whose bytes sum to 12,582,912, 3 pack versions and 1 mesh the stub job made, none of the 3 blobs nothing names, and document.closure passes on it`, () => {
    const world = worldIn(join(evidence(), 'clean'));
    const read = readClosure(shows.bin(CLEAN), world);
    expect([
      ...listingFailures(read.listing, world.scene),
      ...resultFailures(read.rows.get(OWN_LISTING), 'PASS', 'document.closure on the revision\'s own listing'),
    ]).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted lister that follows no material, no pack's own entries and no requires.packs lists 11 and fails document.closure, naming the 5 it missed`, () => {
    const plantedBin = shows.bin(LISTER_FOLLOWS_NOTHING);
    const cleanWorld = worldIn(join(evidence(), 'clean'));
    const clean = readClosure(shows.bin(CLEAN), cleanWorld);
    const missed = missedByLister(clean.listing, cleanWorld.scene);
    const plantedWorld = worldIn(join(evidence(), 'planted'));
    const planted = readClosure(plantedBin, plantedWorld);
    const row = planted.rows.get(OWN_LISTING);
    const what = 'document.closure on the planted lister\'s listing';
    expect([
      ...(missed.length === LISTER_MISSES ? [] : [`the clean listing holds ${missed.length} of the ${LISTER_MISSES} entries the planted lister misses`]),
      ...(planted.listing.entries.length === LISTER_LISTS ? [] : [`the planted lister lists ${planted.listing.entries.length} entries, not ${LISTER_LISTS}`]),
      ...missed.filter((m) => planted.listing.entries.some((e) => e.sha256 === m.sha256)).map((m) => `the planted lister lists the ${m.role} ${m.name}, which it was to miss`),
      ...resultFailures(row, 'FAIL', what),
      ...unnamedBy(row, missed, what),
    ]).toEqual([]);
  }, TIMEOUT);
});
