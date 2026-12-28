import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, partitionMisses, referenceGraph, routeMisses, tiledBake } from './helpers.ts';
import { DECK_PAIR, PAIRS, bridgeLevel } from './level.ts';

describe(`${AC[4]} a stitcher that omits opposite-edge portals breaks criterion 1's cross-tile routes`, () => {
  it(`${AC[4]} planted no_opposite_edge_portals: criterion 1's check names a walk link across a tile edge with no portal and finds no route along the deck`, async () => {
    const w = bridgeLevel();
    const ref = await referenceGraph(w);
    const tiled = await tiledBake(w, 'no_opposite_edge_portals');
    const lost = partitionMisses(tiled, ref);
    expect(lost.some((m) => /^the reference graph's walk .* from tile \(\d, \d\) to tile \(\d, \d\), is in no portal$/.test(m)), `criterion 1's check names a walk link with no portal: ${lost.join('; ')}`).toBe(true);
    const misses = routeMisses(tiled, ref, PAIRS).misses;
    expect(misses.some((m) => m.startsWith(`${DECK_PAIR.name}: no route over the tiles and portals`)), `criterion 1's route check fails the deck: ${misses.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
