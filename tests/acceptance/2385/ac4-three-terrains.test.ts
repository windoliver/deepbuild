import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, atlasStore, keyOf, listed, namesCell, namesLabels, ofRecipe, passing, refused, squareDoc, useDir, useRender, type Cell, type Recipe,
} from './helpers.ts';

const ID = AC[4];
const bin = useRender();
const dir = useDir();

const G = 'grass';
const W = 'water';
const S = 'sand';
const CELLS: Cell[] = Array.from({ length: 64 }, (_, k) => [[0, 2 * k, W], [1, 2 * k, G], [2, 2 * k, S]] as Cell[]).flat();
const BETWEEN: Recipe = {
  cells: CELLS, rules: 'sides', precedence: [W, S, G],
  tiles: [
    { tile: 0, terrain: G, labels: [G, G, G, G] }, { tile: 1, terrain: W, labels: [W, W, W, W] }, { tile: 2, terrain: S, labels: [S, S, S, S] },
    { tile: 3, terrain: G, labels: [G, G, G, W] }, { tile: 4, terrain: G, labels: [G, S, G, G] },
  ],
};

describe(`${ID} three terrains on one square cell`, () => {
  it(`${ID} grass between water and sand is refused naming cell (1, 0) and the labels [grass, sand, grass, water], and with a tile of those labels added every grass cell takes it`, () => {
    const { store, asset } = atlasStore(dir(), 6);
    const errors = refused(bin(), squareDoc('three-terrains', asset, BETWEEN), store, 'grass between water and sand');
    const naming = ofRecipe(errors).filter((e) => namesCell(e, CELLS, 1, 0) && namesLabels(e, [G, S, G, W]));
    expect(naming.length, `an error names the recipe, cell (1, 0) and the labels [grass, sand, grass, water]; the errors:\n  ${listed(errors)}`).toBeGreaterThan(0);
    const added = { ...BETWEEN, tiles: [...BETWEEN.tiles, { tile: 5, terrain: G, labels: [G, S, G, W] }] };
    const got = passing(bin(), squareDoc('three-terrains-added', asset, added), store, 'with grass [grass, sand, grass, water] added');
    expect(CELLS.filter(([, , t]) => t === G).map(([x, y]) => got.get(keyOf(x, y))), 'all 64 grass cells take tile 5').toEqual(Array(64).fill(5));
  }, TIMEOUT);
});
