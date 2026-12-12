import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, atlasStore, keyOf, listed, namesCell, ofRecipe, passing, refused, squareDoc, useDir, useRender, type Cell, type Recipe, type Tile,
} from './helpers.ts';

const ID = AC[5];
const bin = useRender();
const dir = useDir();

const G = 'grass';
const W = 'water';
const POND = ['2,2', '3,2'];
const CELLS: Cell[] = Array.from({ length: 30 }, (_, k): Cell => [k % 6, Math.floor(k / 6), POND.includes(keyOf(k % 6, Math.floor(k / 6))) ? W : G]);
const waterAt = (...at: number[]): string[] => Array.from({ length: 8 }, (_, i) => (at.includes(i) ? W : G));
const FORTY_SEVEN: Tile[] = Array.from({ length: 256 }, (_, m) => m)
  .filter((m) => [1, 3, 5, 7].every((c) => !(m >> c & 1) || (!(m >> (c - 1) & 1) && !(m >> ((c + 1) % 8) & 1))))
  .map((m, k) => ({ tile: k, terrain: G, labels: waterAt(...[0, 1, 2, 3, 4, 5, 6, 7].filter((i) => m >> i & 1)) }));
const FIELD: Recipe = { cells: CELLS, rules: 'corners_and_sides', precedence: [W, G], tiles: [...FORTY_SEVEN, { tile: FORTY_SEVEN.length, terrain: W, labels: Array(8).fill(W) }] };
const EXPECTED: Record<string, string[]> = {
  '2,1': waterAt(4), '3,1': waterAt(4), '2,3': waterAt(0), '3,3': waterAt(0), '1,2': waterAt(2), '4,2': waterAt(6),
  '1,1': waterAt(3), '4,1': waterAt(5), '1,3': waterAt(1), '4,3': waterAt(7),
};

describe(`${ID} a corner beside a side of another terrain reads the cell's own`, () => {
  it(`${ID} around a 2 × 1 pond the ten cells that touch it take the tiles with water below, above, at one side or at one corner, and the other 18 grass cells the plain tile`, () => {
    expect(FORTY_SEVEN.length, 'one grass tile for each of the 47 masks').toBe(47);
    const { store, asset } = atlasStore(dir(), FIELD.tiles.length);
    const got = passing(bin(), squareDoc('pond', asset, FIELD), store, 'the pond field');
    const off = CELLS.filter(([, , t]) => t === G).flatMap(([x, y]) => {
      const labels = EXPECTED[keyOf(x, y)] ?? waterAt();
      const t = FIELD.tiles.find((c) => c.tile === got.get(keyOf(x, y)));
      return t?.terrain === G && t.labels?.join() === labels.join() ? [] : [`cell (${x}, ${y}): tile ${got.get(keyOf(x, y))} [${t?.labels?.join(', ')}], wanted [${labels.join(', ')}]`];
    });
    expect(off, 'each of the 28 grass cells takes the tile the criterion names').toEqual([]);
  }, TIMEOUT);

  it(`${ID} planted terrain_square_every_corner finds no tile at four cells, is refused and fails, naming (2, 1)`, () => {
    const { store, asset } = atlasStore(dir(), FIELD.tiles.length);
    const errors = refused(bin(), squareDoc('pond-every-corner', asset, FIELD), store, 'the pond field reading every corner', 'terrain_square_every_corner');
    expect(ofRecipe(errors).filter((e) => namesCell(e, CELLS, 2, 1)).length, `an error names the recipe and cell (2, 1); the errors:\n  ${listed(errors)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
