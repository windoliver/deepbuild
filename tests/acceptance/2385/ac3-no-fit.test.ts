import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, atlasStore, listed, namesCell, namesLabels, namesTerrain, ofRecipe, passing, refused, squareDoc, strip, useDir, useRender, type Recipe,
} from './helpers.ts';

const ID = AC[3];
const bin = useRender();
const dir = useDir();

const G = 'grass';
const W = 'water';
const S = 'sand';
const CELLS = strip(G, W);
const SAND_IN_PLACE: Recipe = {
  cells: CELLS, rules: 'sides', precedence: [W, S, G],
  tiles: [{ tile: 0, terrain: G, labels: [G, G, G, G] }, { tile: 1, terrain: W, labels: [W, W, W, W] }, { tile: 2, terrain: G, labels: [G, S, G, G] }],
};
const WRITTEN_FROM_THE_RIGHT: Recipe = {
  cells: CELLS, rules: 'sides', precedence: [W, G],
  tiles: [{ tile: 0, terrain: G, labels: [G, G, G, G] }, { tile: 1, terrain: W, labels: [W, W, W, W] }, { tile: 2, terrain: G, labels: [W, G, G, G] }],
};
const FIXTURES: [string, Recipe][] = [['grass with sand to its right in place of the third tile', SAND_IN_PLACE], ['the third tile written [water, grass, grass, grass]', WRITTEN_FROM_THE_RIGHT]];

describe(`${ID} a square cell no tile fits is refused`, () => {
  it(`${ID} each fixture is refused at check with ref_unresolved, naming cell (0, 0), grass and the labels [grass, water, grass, grass]`, () => {
    for (const [what, r] of FIXTURES) {
      const { store, asset } = atlasStore(dir(), 3);
      const errors = refused(bin(), squareDoc('no-fit', asset, r), store, what);
      const naming = ofRecipe(errors).filter((e) => e.code === 'ref_unresolved' && namesCell(e, CELLS, 0, 0) && namesTerrain(e, G) && namesLabels(e, [G, W, G, G]));
      expect(naming.length, `${what}: a ref_unresolved error names the recipe, cell (0, 0), terrain grass and the labels [grass, water, grass, grass]; the errors:\n  ${listed(errors)}`).toBeGreaterThan(0);
    }
  }, TIMEOUT);

  it(`${ID} planted terrain_square_any_tile passes both fixtures, which fails the refusal`, () => {
    for (const [what, r] of FIXTURES) {
      const { store, asset } = atlasStore(dir(), 3);
      const got = passing(bin(), squareDoc('no-fit-any-tile', asset, r), store, `${what}, planted`, 'terrain_square_any_tile');
      expect([0, 2], `${what}, planted: cell (0, 0) takes a grass tile in place of one that fits, got ${got.get('0,0')}`).toContain(got.get('0,0'));
    }
  }, TIMEOUT);
});
