import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIB, OTHER_EMISSION_SEED } from './fixture.ts';
import {
  CLEAN, CRITERIA, ENTRIES, OWN_LISTING, TIMEOUT, closureCheck, droppedFailures, entriesChanged, listingWithout, plantedReq, readClosure,
  resultFailures, storeMovedTo, useEvidence, useShows, worldIn,
} from './helpers.ts';

const ID = CRITERIA.droppedEntry;
const shows = useShows([CLEAN]);
const evidence = useEvidence();

describe(`${ID} document.closure fails on a listing that lacks an entry, and an entry is its role and its content`, () => {
  it(`${ID} each of the 16 listings planted with one entry dropped fails document.closure naming that entry's role and hash and no entry still listed, while the revision's own listing passes`, () => {
    const world = worldIn(join(evidence(), 'scene'));
    const bin = shows.bin(CLEAN);
    const { listing } = readClosure(bin, world);
    expect(listing.entries.length, 'closure.scene lists 16 entries to drop one at a time').toBe(ENTRIES);
    const planted = listing.entries.map((_, k) => ({ id: plantedReq(k), check: closureCheck(listingWithout(world.store, listing, k)) }));
    const judged = readClosure(bin, world, planted);
    const failures = listing.entries.flatMap((_, k) => droppedFailures(judged.rows.get(plantedReq(k)), listing, k));
    const failed = listing.entries.filter((_, k) => judged.rows.get(plantedReq(k))?.result === 'FAIL').length;
    expect([
      ...resultFailures(judged.rows.get(OWN_LISTING), 'PASS', 'document.closure on the revision\'s own listing'),
      ...(failed === ENTRIES ? [] : [`${failed} of the ${ENTRIES} planted listings fail document.closure`]),
      ...failures,
    ]).toEqual([]);
  }, TIMEOUT);

  it(`${ID} replacing one material map with a different valid image changes that entry's hash and no other entry, and moving the store to another folder changes 0 entries`, () => {
    const bin = shows.bin(CLEAN);
    const world = worldIn(join(evidence(), 'scene'));
    const before = readClosure(bin, world).listing;
    const swappedWorld = worldIn(join(evidence(), 'swapped'), { emissionSeed: OTHER_EMISSION_SEED });
    const swapped = readClosure(bin, swappedWorld).listing;
    const moved = readClosure(bin, storeMovedTo(world, join(evidence(), 'moved-store'))).listing;
    const [was, now] = [world.scene.named.byMaps.emission, swappedWorld.scene.named.byMaps.emission];
    const bySwap = entriesChanged(before, swapped);
    const byMove = entriesChanged(before, moved);
    const shown = (list: { role: string; name: string; sha256: string; bytes: number }[]): string => JSON.stringify(list.map((e) => [e.role, e.name, e.sha256.slice(0, 12), e.bytes]));
    expect([
      ...(was === now ? ['the replacement map has the bytes of the map it replaces'] : []),
      ...(bySwap.gone.length === 1 && bySwap.gone[0]!.role === 'asset' && bySwap.gone[0]!.sha256 === was ? [] : [`with the map replaced the entries gone are ${shown(bySwap.gone)}, not the one asset ${was.slice(0, 12)}`]),
      ...(bySwap.come.length === 1 && bySwap.come[0]!.role === 'asset' && bySwap.come[0]!.sha256 === now && bySwap.come[0]!.bytes === MIB ? [] : [`with the map replaced the entries new are ${shown(bySwap.come)}, not the one asset ${now.slice(0, 12)} of ${MIB} bytes`]),
      ...(swapped.entries.length === ENTRIES ? [] : [`with the map replaced the listing holds ${swapped.entries.length} entries, not ${ENTRIES}`]),
      ...(byMove.gone.length + byMove.come.length === 0 ? [] : [`with the store moved ${byMove.gone.length + byMove.come.length} entries changed: gone ${shown(byMove.gone)}, new ${shown(byMove.come)}`]),
      ...(moved.entries.length === ENTRIES ? [] : [`with the store moved the listing holds ${moved.entries.length} entries, not ${ENTRIES}`]),
    ]).toEqual([]);
  }, TIMEOUT);
});
