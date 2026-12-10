import { worldOf, type Solid, type V3 } from '../271/level.ts';
import type { JsonObject } from '../2009/helpers.ts';

export type { V3 };
export type Tile = [number, number];

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

export const TILE_SIZE = 16;
export const TILES_ACROSS = 4;
export const CAPSULE = { radius: 0.38, height: 1.45 };
export const CLIMB = 0.35;
export const CELL = 0.5;
export const LINKS = { jump: { rise: 1.25 }, drop: { fall: 3.4 } };

export const BRIDGE: Record<string, Solid> = {
  ground: slab(0, 64, -0.2, 0, 0, 64),
  deck: slab(4, 60, 2.8, 3, 40, 44),
  pier_a: slab(10, 11, 0, 2.8, 40, 44),
  pier_b: slab(26, 27, 0, 2.8, 40, 44),
  pier_c: slab(42, 43, 0, 2.8, 40, 44),
  pier_d: slab(54, 55, 0, 2.8, 40, 44),
  block: slab(28, 32, 0, 1, 22, 26),
};
export const CRATE_IN_2_1 = slab(40, 41, 0, 1, 28, 29);
export const CRATE_IN_1_1 = slab(20, 21, 0, 1, 20, 21);

export const bridgeLevel = (): JsonObject => worldOf(BRIDGE);
export const bridgeWithCrateIn21 = (): JsonObject => worldOf({ ...BRIDGE, crate: CRATE_IN_2_1 });
export const bridgeWithCrateIn11 = (): JsonObject => worldOf({ ...BRIDGE, crate: CRATE_IN_1_1 });

export const referenceParams = (): JsonObject => ({ form: 'grid', capsule: { ...CAPSULE }, climb: CLIMB, cell: CELL, links: JSON.parse(JSON.stringify(LINKS)) as JsonObject });
export const tiledParams = (): JsonObject => ({ ...referenceParams(), tiled: { tile_size: TILE_SIZE } });

export interface Pair { name: string; from: V3; to: V3 }
export const DECK_PAIR: Pair = { name: 'along the bridge deck from tile (0, 2) to tile (3, 2)', from: [5.25, 3, 42.25], to: [58.75, 3, 42.25] };
export const GROUND_PAIR: Pair = { name: 'across the ground under the bridge from tile (0, 0) to tile (3, 3)', from: [2.25, 0, 2.25], to: [61.75, 0, 61.75] };
export const BLOCK_PAIR: Pair = { name: 'off the block in tile (1, 1) down to the ground in tile (2, 1)', from: [30.25, 1, 24.25], to: [33.25, 0, 24.25] };
export const PAIRS: Pair[] = [DECK_PAIR, GROUND_PAIR, BLOCK_PAIR];
export const DECK_TILES: Tile[] = [[0, 2], [1, 2], [2, 2], [3, 2]];
export const CHANGED: Tile = [2, 1];
export const LINK_FROM: Tile = [1, 1];
export const LINK_TO: Tile = [2, 1];
