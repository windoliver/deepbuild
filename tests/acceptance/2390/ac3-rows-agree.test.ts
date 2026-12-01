import { describe, expect, it } from 'vitest';
import { ROWS_PAGE, ROW_CENTERS, SEVEN, SHEET_NAME, eightCellRows, eightCellsShown, type Sheet } from './fixtures.ts';
import { AC, TIMEOUT, agreementProblems, firstNames, none, pixelAt, shows, useBin, useTemp, type Image } from './helpers.ts';

const ID = AC[3];
const bin = useBin('deep-show');
const temp = useTemp();
const SHEETS: Sheet[] = ['packed', 'spaced'];

function rowsDrawnAsWritten(bin: string, evidence: string, sheet: Sheet): Image {
  const what = `the fixture's tile set on ${SHEET_NAME[sheet]}, shown with no mode`;
  const rows = eightCellRows(bin, evidence, sheet, what);
  expect([rows.width, rows.height], `${what}: the snapshot is the page, one px a u`).toEqual(ROWS_PAGE);
  ROW_CENTERS.forEach(([x, y], k) => {
    expect(shows(pixelAt(rows, x, y), SEVEN[k]!), `${what}: the row with tile: ${k}, centered at (${x}, ${y}), shows cell ${k}'s color (${SEVEN[k]!.join(', ')}) there, got (${pixelAt(rows, x, y).join(', ')})`).toBe(true);
  });
  return rows;
}

describe(`${ID} a tile set row and the mode's box read the same cell`, () => {
  for (const sheet of SHEETS) {
    it(`${ID} on ${SHEET_NAME[sheet]}, for each k from 0 to 6, a tile set row with tile: k shows at its center the color at the center of box k`, () => {
      const rows = rowsDrawnAsWritten(bin(), temp(), sheet);
      const what = `atlas_cells beside the tile set's rows on ${SHEET_NAME[sheet]}`;
      none(agreementProblems(eightCellsShown(bin(), temp(), sheet, what), rows, ROW_CENTERS), what);
    }, TIMEOUT);
  }

  it(`${ID} a planted mode with cell arithmetic of its own, one row off, fails, naming the first index that disagrees`, () => {
    const rows = rowsDrawnAsWritten(bin(), temp(), 'packed');
    const what = `atlas_cells beside the tile set's rows on ${SHEET_NAME.packed}, planted atlas_cells_one_row_off`;
    firstNames(agreementProblems(eightCellsShown(bin(), temp(), 'packed', what, 'atlas_cells_one_row_off'), rows, ROW_CENTERS), 0, what);
  }, TIMEOUT);
});
