import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, atlasStore, keyOf, listed, namesCell, namesLabels, ofRecipe, passing, refused, squareDoc, strip, useDir, useRender, type Recipe,
} from './helpers.ts';

const ID = AC[2];
const bin = useRender();
const dir = useDir();

const G = 'grass';
const W = 'water';
const CELLS = strip(G, W);
const FIRST: Recipe = {
  cells: CELLS, rules: 'sides', precedence: [W, G],
  tiles: [{ tile: 0, terrain: G, labels: [G, G, G, G] }, { tile: 1, terrain: W, labels: [W, W, W, W] }, { tile: 2, terrain: G, labels: [G, W, G, G] }],
};
const SECOND: Recipe = {
  cells: CELLS, rules: 'sides', precedence: [G, W],
  tiles: [{ tile: 0, terrain: G, labels: [G, G, G, G] }, { tile: 1, terrain: W, labels: [W, W, W, W] }, { tile: 2, terrain: W, labels: [W, W, W, G] }],
};
const tilesBy = (got: Map<string, number>, terrain: string): number[] => CELLS.filter(([, , t]) => t === terrain).map(([x, y]) => got.get(keyOf(x, y))!);

describe(`${ID} one side of a square border draws the transition`, () => {
  it(`${ID} with precedence [water, grass] every grass cell takes grass with water to its right and every water cell plain water; with [grass, water] every water cell takes water with grass to its left and every grass cell plain grass`, () => {
    const { store, asset } = atlasStore(dir(), 3);
    const first = passing(bin(), squareDoc('border-water-first', asset, FIRST), store, 'the first fixture');
    expect(tilesBy(first, G), 'the 64 grass cells take tile 2, grass with water to its right').toEqual(Array(64).fill(2));
    expect(tilesBy(first, W), 'the 64 water cells take tile 1, plain water').toEqual(Array(64).fill(1));
    const second = passing(bin(), squareDoc('border-grass-first', asset, SECOND), store, 'the second fixture');
    expect(tilesBy(second, W), 'the 64 water cells take tile 2, water with grass to its left').toEqual(Array(64).fill(2));
    expect(tilesBy(second, G), 'the 64 grass cells take tile 0, plain grass').toEqual(Array(64).fill(0));
  }, TIMEOUT);

  it(`${ID} planted terrain_square_no_precedence is refused on the first fixture, naming cell (1, 0) and the labels [water, water, water, grass] it wanted`, () => {
    const { store, asset } = atlasStore(dir(), 3);
    const errors = refused(bin(), squareDoc('border-no-precedence', asset, FIRST), store, 'the first fixture with no precedence', 'terrain_square_no_precedence');
    const naming = ofRecipe(errors).filter((e) => namesCell(e, CELLS, 1, 0) && namesLabels(e, [W, W, W, G]));
    expect(naming.length, `an error names the recipe, cell (1, 0) and the labels [water, water, water, grass]; the errors:\n  ${listed(errors)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
