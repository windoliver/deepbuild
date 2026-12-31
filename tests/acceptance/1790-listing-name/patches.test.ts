import { describe, expect, it } from 'vitest';
import {
  CLEAN, LISTS_EVERY_REVISION, MOVE_IMAGE, TIMEOUT, TINT_MATERIAL, hashesListed, listingNamedBy, namingOf, patchClosureScene, swapEmissionMap,
  useEvidence, useShows,
} from './helpers.ts';

const shows = useShows([CLEAN, LISTS_EVERY_REVISION]);
const evidence = useEvidence();

describe('the doc.patched events of closure.scene, patched through deep-show run', () => {
  it('Scope: a patch that swaps a material map is recorded by an event naming the listing, written by hash, that holds the new map and not the old one', () => {
    const h = patchClosureScene(shows.bin(CLEAN), evidence(), (otherMap) => [swapEmissionMap(otherMap)]);
    const before = hashesListed(h.store, h.shown);
    const after = hashesListed(h.store, listingNamedBy(h.store, h.events[0]!));
    const oldMap = h.scene.named.byMaps.emission;
    expect({ gone: before.filter((s) => !after.includes(s)), come: after.filter((s) => !before.includes(s)) }).toEqual({ gone: [oldMap], come: [h.otherMap] });
  }, TIMEOUT);

  it('part of criterion 4, and Scope: two patches that change only values each name the listing hash of the revision before, and no second listing is written', () => {
    const h = patchClosureScene(shows.bin(CLEAN), evidence(), () => [MOVE_IMAGE, TINT_MATERIAL]);
    expect(namingOf(h)).toEqual({ renamedAt: [], listingsHeld: 1 });
  }, TIMEOUT);

  it('part of criterion 4, and Scope: a planted lister that writes every revision a listing of its own is caught at both value patches', () => {
    const h = patchClosureScene(shows.bin(LISTS_EVERY_REVISION), evidence(), () => [MOVE_IMAGE, TINT_MATERIAL]);
    expect(namingOf(h)).toEqual({ renamedAt: [2, 3], listingsHeld: 3 });
  }, TIMEOUT);
});
