import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, onlyTileChangedMisses, tileName, tiledBake } from './helpers.ts';
import { CHANGED, bridgeLevel, bridgeWithCrateIn21 } from './level.ts';

describe(`${AC[2]} geometry changed inside tile (2, 1) changes that tile's hash and its boundary portals alone`, () => {
  it(`${AC[2]} a crate added inside tile (2, 1) changes tile (2, 1)'s hash and leaves the other 15 tiles and every portal away from it byte-identical`, async () => {
    const before = await tiledBake(bridgeLevel());
    const after = await tiledBake(bridgeWithCrateIn21());
    expect(onlyTileChangedMisses(before, after, CHANGED), `only tile ${tileName(CHANGED)} changes`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} planted tile_keyed_by_level: tiles keyed by the whole level change all 16 hashes with the crate, and the check names tile (0, 0)`, async () => {
    const before = await tiledBake(bridgeLevel(), 'tile_keyed_by_level');
    const after = await tiledBake(bridgeWithCrateIn21(), 'tile_keyed_by_level');
    const misses = onlyTileChangedMisses(before, after, CHANGED);
    expect(misses.some((m) => m.startsWith('tile (0, 0)\'s hash changed')), `the planted tiler fails naming tile (0, 0): ${misses.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
