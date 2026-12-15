import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, crossTileLinkMisses, partitionMisses, referenceGraph, routeMisses, tileName, tiledBake } from './helpers.ts';
import { BLOCK_PAIR, LINK_FROM, LINK_TO, bridgeLevel, bridgeWithCrateIn11, bridgeWithCrateIn21, type Tile } from './level.ts';
import type { JsonObject } from '../2009/helpers.ts';

const REBUILDS: [string, Tile, () => JsonObject][] = [
  ['tile (1, 1) rebuilt with a crate inside it', LINK_FROM, bridgeWithCrateIn11],
  ['tile (2, 1) rebuilt with a crate inside it', LINK_TO, bridgeWithCrateIn21],
];

describe(`${AC[3]} a drop link from tile (1, 1) to tile (2, 1) resolves after either tile rebuilds`, () => {
  it(`${AC[3]} after tile (1, 1) and after tile (2, 1) rebuild, every drop link the reference graph holds from (1, 1) to (2, 1) is a portal resolving to its ends, the tiles hold the reference graph exactly, and the route off the block costs the reference graph's within 1e-6 m`, async () => {
    const base = await tiledBake(bridgeLevel());
    for (const [what, tile, level] of REBUILDS) {
      const w = level();
      const ref = await referenceGraph(w);
      const tiled = await tiledBake(w);
      expect(tiled.tiles.get(tileName(tile))!.sha, `${what}: its hash changed`).not.toBe(base.tiles.get(tileName(tile))!.sha);
      expect(crossTileLinkMisses(tiled, ref, 'drop', LINK_FROM, LINK_TO), `${what}: the drop links resolve`).toEqual([]);
      expect(partitionMisses(tiled, ref), `${what}: the tiles and portals hold the reference graph exactly`).toEqual([]);
      expect(routeMisses(tiled, ref, [BLOCK_PAIR]).misses, `${what}: the route off the block costs the reference graph's`).toEqual([]);
    }
  }, TIMEOUT);

  it(`${AC[3]} planted cross_tile_links_dropped: a stitcher that keeps walk portals only leaves the drop link from (1, 1) to (2, 1) unresolved, and the route off the block costs more than the reference graph's`, async () => {
    const w = bridgeLevel();
    const ref = await referenceGraph(w);
    const tiled = await tiledBake(w, 'cross_tile_links_dropped');
    expect(crossTileLinkMisses(tiled, ref, 'drop', LINK_FROM, LINK_TO).some((m) => m.includes('has no portal')), 'the planted stitcher fails naming the unresolved drop link').toBe(true);
    expect(routeMisses(tiled, ref, [BLOCK_PAIR]).misses.join('; '), 'the planted stitcher\'s route off the block misses the reference cost').toMatch(/costs .*, the reference graph's|no route/);
  }, TIMEOUT);
});
