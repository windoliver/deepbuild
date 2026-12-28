import { describe, expect, it } from 'vitest';
import { AC, MANIFEST, TIMEOUT, allTiles, partitionMisses, referenceGraph, routeMisses, runNavigate, tileName, tileOutput, tiledBake } from './helpers.ts';
import { DECK_PAIR, DECK_TILES, PAIRS, bridgeLevel, tiledParams } from './level.ts';
import { PROOF, otherTriples, writeJobFor } from './triples.ts';

describe(`${AC[1]} the 4 x 4 tile bridge level bakes 16 tiles whose stitched routes cost the reference graph's`, () => {
  it(`${AC[1]} the tiled bake writes 16 tiles of 16 m keyed by their sha256 that hold exactly the reference graph's nodes and links, every cross-tile link a portal, and each pair's cheapest route over tiles and portals costs the reference graph's within 1e-6 m, the deck's crossing all 4 tiles of row 2`, async () => {
    const w = bridgeLevel();
    const ref = await referenceGraph(w);
    const tiled = await tiledBake(w);
    expect(partitionMisses(tiled, ref), 'the tiles and portals hold the reference graph exactly').toEqual([]);
    const routes = routeMisses(tiled, ref, PAIRS);
    expect(routes.misses, 'every pair routes over the tiles and portals at the reference graph\'s cost').toEqual([]);
    expect(DECK_TILES.map(tileName).filter((t) => !routes.tilesCrossed[DECK_PAIR.name]?.includes(t)), 'the deck\'s route crosses all 4 tiles of row 2').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} the 16 tiles and the manifest are the same bytes baked twice here and in the Linux x86_64 and wasm32 exports; without either export the test is INCONCLUSIVE`, async () => {
    const w = bridgeLevel();
    const first = await tiledBake(w);
    const again = await runNavigate(tiledParams(), w);
    const names = [MANIFEST, ...allTiles().map(tileOutput)];
    expect(names.filter((n) => !again[n]?.equals(first.outputs[n]!)), 'a second bake here gives the same bytes').toEqual([]);
    writeJobFor('bridge', tiledParams(), w);
    const { misses, unread } = otherTriples(Object.fromEntries(names.map((n) => [n, first.outputs[n]!])));
    expect(misses, 'the other triples\' tiles and manifest are this machine\'s bytes').toEqual([]);
    if (unread.length) throw Error(`INCONCLUSIVE: ${unread.join('; ')} (jobs written to ${PROOF}); this is not a pass`);
  }, TIMEOUT);
});
