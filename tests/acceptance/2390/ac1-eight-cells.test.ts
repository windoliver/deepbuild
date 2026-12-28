import { describe, expect, it } from 'vitest';
import { CLEAR_CELL, EIGHT_LISTED, SEVEN, eightCellNameOf, eightCellOwn, eightCellsShown } from './fixtures.ts';
import { AC, TIMEOUT, aloneProblems, boxProblems, emptyProblems, firstNames, heldIn, listProblems, none, useBin, useTemp, type Page } from './helpers.ts';

const ID = AC[1];
const bin = useBin('deep-show');
const temp = useTemp();
const WHAT = 'atlas_cells of the eight-cell atlas of 64 × 32 px';
const SIDE = 48;

const colored = (page: Page): Page => ({ ...page, cells: page.cells.filter((cell) => cell.index < SEVEN.length) });
const problems = (page: Page): string[] => [
  ...listProblems(page, EIGHT_LISTED),
  ...emptyProblems(page, [CLEAR_CELL]),
  ...boxProblems(page, SIDE),
  ...aloneProblems(colored(page), eightCellNameOf, eightCellOwn),
];

describe(`${ID} a fixture atlas of 64 × 32 px with cells of 16 px, cells 0 to 6 each one flat color of seven and cell 7 clear`, () => {
  it(`${ID} the reply lists indices 0 to 7 in order, cells: 8, next none, empty true for 7 alone, eight boxes of 48 × 48 px of which no two overlap, and every pixel of box k is cell k's color for k from 0 to 6`, () => {
    none(problems(eightCellsShown(bin(), temp(), 'packed', WHAT)), WHAT);
  }, TIMEOUT);

  it(`${ID} a planted mode that counts cells down the columns shows cell 4's color in box 1 and fails, naming index 1`, () => {
    const what = `${WHAT}, planted atlas_cells_down_columns`;
    const page = eightCellsShown(bin(), temp(), 'packed', what, 'atlas_cells_down_columns');
    const second = page.cells.find((cell) => cell.index === 1);
    expect(second, `${what}: drawn lists index 1`).toBeDefined();
    expect(heldIn(page.picture, second!.box, eightCellNameOf).map((held) => held.name), `${what}: box 1 shows cell 4's color`).toEqual(['cell 4\'s color']);
    const failures = problems(page);
    firstNames(failures, 1, what);
    expect(failures[0], `${what}: the failure says what box 1 holds`).toContain('cell 4\'s color');
  }, TIMEOUT);
});
