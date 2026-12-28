import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, atlasStore, keyOf, listed, namesTile, namesWord, ofRecipe, passing, refused, squareDoc, useDir, useRender, type Cell, type Recipe,
} from './helpers.ts';

const ID = AC[6];
const bin = useRender();
const dir = useDir();

const G = 'grass';
const ST = 'stone';
const sixByFive = (terrain: (x: number, y: number) => string): Cell[] => Array.from({ length: 30 }, (_, k): Cell => [k % 6, Math.floor(k / 6), terrain(k % 6, Math.floor(k / 6))]);
const FLOOR: Recipe = { cells: sixByFive(() => G), rules: 'corners_and_sides', tiles: [0, 1, 2, 3].map((tile) => ({ tile, terrain: G })) };
const FIELD: Recipe = {
  cells: sixByFive((_, y) => (y < 2 ? ST : G)), rules: 'sides',
  tiles: [{ tile: 0, terrain: G, labels: [G, G, G, G] }, { tile: 1, terrain: ST, labels: [ST, ST, ST, ST] }],
};
const STONE_ABOVE = { ...FIELD, tiles: [...FIELD.tiles, { tile: 2, terrain: G, labels: [ST, G, G, G] }] };
const onOwnTile = (got: Map<string, number>): string[] => FIELD.cells.flatMap(([x, y, t]) => (got.get(keyOf(x, y)) === (t === G ? 0 : 1) ? [] : [`cell (${x}, ${y}) ${t} took tile ${got.get(keyOf(x, y))}`]));

describe(`${ID} tiles with no labels, and tiles no cell could take`, () => {
  it(`${ID} a 6 × 5 floor of four unlabelled grass tiles passes, spreads over more than one, and keeps every cell's tile when a cell is added at (6, 2), (-1, 0) or (3, 5)`, () => {
    const { store, asset } = atlasStore(dir(), 4);
    const before = passing(bin(), squareDoc('floor', asset, FLOOR), store, 'the unlabelled floor');
    expect(new Set(FLOOR.cells.map(([x, y]) => before.get(keyOf(x, y)))).size, 'the 30 cells spread over more than one of the four tiles').toBeGreaterThan(1);
    for (const [x, y] of [[6, 2], [-1, 0], [3, 5]] as [number, number][]) {
      const after = passing(bin(), squareDoc('floor-added', asset, { ...FLOOR, cells: [[x, y, G], ...FLOOR.cells] }), store, `the floor with (${x}, ${y}) added`);
      expect(after.has(keyOf(x, y)), `the added cell (${x}, ${y}) takes a tile`).toBe(true);
      const moved = FLOOR.cells.filter(([cx, cy]) => after.get(keyOf(cx, cy)) !== before.get(keyOf(cx, cy))).map(([cx, cy]) => `(${cx}, ${cy})`);
      expect(moved, `adding (${x}, ${y}) changes no other cell's tile`).toEqual([]);
    }
  }, TIMEOUT);

  it(`${ID} grass and stone that precedence doesn't order pass on their own plain tiles, and a third tile, grass with stone above, is refused naming the tile and stone`, () => {
    const { store, asset } = atlasStore(dir(), 3);
    const got = passing(bin(), squareDoc('grass-stone', asset, FIELD), store, 'the grass and stone field');
    expect(onOwnTile(got), 'each cell takes its own terrain\'s plain tile').toEqual([]);
    const errors = refused(bin(), squareDoc('grass-stone-above', asset, STONE_ABOVE), store, 'the field with grass with stone above');
    const naming = ofRecipe(errors).filter((e) => namesTile(e, 2, 2) && namesWord(e, ST));
    expect(naming.length, `an error names the recipe, tile 2 and stone; the errors:\n  ${listed(errors)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${ID} planted terrain_square_keeps_unreachable_tile passes the field with grass with stone above, which fails the refusal`, () => {
    const { store, asset } = atlasStore(dir(), 3);
    const got = passing(bin(), squareDoc('grass-stone-kept', asset, STONE_ABOVE), store, 'the field with grass with stone above, planted', 'terrain_square_keeps_unreachable_tile');
    expect(onOwnTile(got), 'each cell takes its own terrain\'s plain tile').toEqual([]);
  }, TIMEOUT);
});
