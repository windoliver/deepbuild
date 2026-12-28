import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, atlasStore, failsNaming, keyOf, labelProblems, mapOf, namesCount, namesTile, none, ofRecipe, passing, readCounterclockwise, refused,
  squareDoc, listed, tileList, tileWith, useDir, useRender, wanted, type Cell, type Recipe, type Rules,
} from './helpers.ts';

const ID = AC[1];
const bin = useRender();
const dir = useDir();

const SIDES_NAMED: Cell[] = [
  [0, 0, 'grass'], [1, 0, 'above'], [2, 0, 'grass'],
  [0, 1, 'left'], [1, 1, 'grass'], [2, 1, 'right'],
  [0, 2, 'grass'], [1, 2, 'below'], [2, 2, 'grass'],
];
const CORNERS_NAMED: Cell[] = [
  [0, 0, 'upper_left'], [1, 0, 'grass'], [2, 0, 'upper_right'],
  [0, 1, 'grass'], [1, 1, 'grass'], [2, 1, 'grass'],
  [0, 2, 'lower_left'], [1, 2, 'grass'], [2, 2, 'lower_right'],
];
const SIDES_FIRST = ['above', 'right', 'below', 'left', 'grass'];
const CORNERS_FIRST = ['upper_right', 'lower_right', 'lower_left', 'upper_left', 'grass'];

interface Case { name: string; cells: Cell[]; rules: Rules; precedence: string[]; clockwise: string[]; counterclockwise: string[] }
const CASES: Case[] = [
  { name: 'sides', cells: SIDES_NAMED, rules: 'sides', precedence: SIDES_FIRST, clockwise: ['above', 'right', 'below', 'left'], counterclockwise: ['right', 'above', 'left', 'below'] },
  { name: 'corners', cells: CORNERS_NAMED, rules: 'corners', precedence: CORNERS_FIRST, clockwise: ['upper_right', 'lower_right', 'lower_left', 'upper_left'], counterclockwise: ['upper_right', 'upper_left', 'lower_left', 'lower_right'] },
  {
    name: 'corners_and_sides with grass corner neighbours', cells: SIDES_NAMED, rules: 'corners_and_sides', precedence: SIDES_FIRST,
    clockwise: ['above', 'grass', 'right', 'grass', 'below', 'grass', 'left', 'grass'], counterclockwise: ['right', 'grass', 'above', 'grass', 'left', 'grass', 'below', 'grass'],
  },
  {
    name: 'corners_and_sides with grass side neighbours', cells: CORNERS_NAMED, rules: 'corners_and_sides', precedence: CORNERS_FIRST,
    clockwise: ['grass', 'upper_right', 'grass', 'lower_right', 'grass', 'lower_left', 'grass', 'upper_left'], counterclockwise: ['grass', 'upper_right', 'grass', 'upper_left', 'grass', 'lower_left', 'grass', 'lower_right'],
  },
];

function recipeOf(c: Case): Recipe {
  const map = mapOf(c.cells);
  const honest = c.cells.map(([x, y, t]) => ({ terrain: t, labels: wanted(map, x, y, c.rules, c.precedence) }));
  const planted = honest.map((s) => ({ terrain: s.terrain, labels: readCounterclockwise(s.labels, c.rules) }));
  return { cells: c.cells, tiles: tileList([...honest, ...planted]), rules: c.rules, precedence: c.precedence };
}
const wantOf = (c: Case) => (x: number, y: number): string[] => wanted(mapOf(c.cells), x, y, c.rules, c.precedence);

describe(`${ID} a square tile's labels read clockwise from the side above`, () => {
  it(`${ID} the center takes the tile whose labels run clockwise from above and never the one listing them counterclockwise from the right, under sides, corners and corners_and_sides, with every cell on a tile of its labels`, () => {
    for (const c of CASES) {
      const r = recipeOf(c);
      const right = tileWith(r.tiles, 'grass', c.clockwise);
      const other = tileWith(r.tiles, 'grass', c.counterclockwise);
      const { store, asset } = atlasStore(dir(), r.tiles.length);
      const got = passing(bin(), squareDoc(`order-${c.rules}-${c.cells === SIDES_NAMED ? 'sides' : 'corners'}`, asset, r), store, c.name);
      expect(got.get(keyOf(1, 1)), `${c.name}: the center takes tile ${right.tile} [${c.clockwise.join(', ')}], never tile ${other.tile}`).toBe(right.tile);
      none(labelProblems(got, c.cells, r.tiles, wantOf(c)), `${c.name}: every cell takes a tile of its terrain with the labels it wants`);
    }
  }, TIMEOUT);

  it(`${ID} planted terrain_labels_counterclockwise takes the other tile and fails, naming cell (1, 1)`, () => {
    for (const c of CASES) {
      const r = recipeOf(c);
      const other = tileWith(r.tiles, 'grass', c.counterclockwise);
      const { store, asset } = atlasStore(dir(), r.tiles.length);
      const got = passing(bin(), squareDoc(`order-planted-${c.rules}`, asset, r), store, `${c.name} planted`, 'terrain_labels_counterclockwise');
      expect(got.get(keyOf(1, 1)), `${c.name}: the planted reading takes the counterclockwise tile`).toBe(other.tile);
      failsNaming(labelProblems(got, c.cells, r.tiles, wantOf(c)), 'cell (1, 1)', `${c.name}: the counterclockwise reading`);
    }
  }, TIMEOUT);

  it(`${ID} a tile with 5 labels under sides is refused, naming the tile and the count`, () => {
    const c = CASES[0]!;
    const r = recipeOf(c);
    const five = { tile: r.tiles.length, terrain: 'grass', labels: ['grass', 'grass', 'grass', 'grass', 'grass'] };
    const { store, asset } = atlasStore(dir(), r.tiles.length + 1);
    const errors = refused(bin(), squareDoc('order-five-labels', asset, { ...r, tiles: [five, ...r.tiles] }), store, 'a tile with 5 labels under sides');
    const naming = ofRecipe(errors).filter((e) => namesTile(e, 0, five.tile) && namesCount(e, 5));
    expect(naming.length, `an error names the recipe, the tile (path items/floor/params/tiles/0 or tile ${five.tile}) and the count 5; the errors:\n  ${listed(errors)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
