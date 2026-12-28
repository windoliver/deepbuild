import { describe, expect, it } from 'vitest';
import { EIGHT_LISTED, eightCellNameOf, eightCellOwn, eightCellsShown } from './fixtures.ts';
import { AC, TIMEOUT, aloneProblems, boxText, colorsHeld, firstNames, heldIn, listProblems, none, useBin, useTemp, type Page } from './helpers.ts';

const ID = AC[2];
const bin = useBin('deep-show');
const temp = useTemp();
const WHAT = 'atlas_cells of the eight cells in the atlas of 69 × 35 px with margin 2 and separation 1';
const FIFTH_RECT = '[19, 19, 16, 16]';

function fifthRectProblems(page: Page): string[] {
  const fifth = page.cells.find((cell) => cell.index === 5);
  const said = fifth ? boxText(fifth.atlasRect) : 'not listed';
  return said === FIFTH_RECT ? [] : [`index 5: its atlas_rect is ${said}, not ${FIFTH_RECT}`];
}
const problems = (page: Page): string[] => [...listProblems(page, EIGHT_LISTED), ...aloneProblems(page, eightCellNameOf, eightCellOwn), ...fifthRectProblems(page)];

describe(`${ID} the same eight cells in an atlas of 69 × 35 px with margin 2 and separation 1`, () => {
  it(`${ID} every box still holds its own cell's color alone, and cell 5's atlas_rect is [19, 19, 16, 16]`, () => {
    none(problems(eightCellsShown(bin(), temp(), 'spaced', WHAT)), WHAT);
  }, TIMEOUT);

  it(`${ID} a planted mode that ignores the margin and the separation mixes two colors in a box and fails, naming the first such index`, () => {
    const what = `${WHAT}, planted atlas_cells_ignore_gaps`;
    const page = eightCellsShown(bin(), temp(), 'spaced', what, 'atlas_cells_ignore_gaps');
    const mixed = page.cells.filter((cell) => colorsHeld(heldIn(page.picture, cell.box, eightCellNameOf)).length >= 2);
    expect(mixed.length, `${what}: a box mixes two colors`).toBeGreaterThan(0);
    const failures = aloneProblems(page, eightCellNameOf, eightCellOwn);
    firstNames(failures, mixed[0]!.index, what);
    expect(failures[0], `${what}: the failure says the box mixes colors`).toMatch(/its box holds \d+ colors, /);
  }, TIMEOUT);
});
