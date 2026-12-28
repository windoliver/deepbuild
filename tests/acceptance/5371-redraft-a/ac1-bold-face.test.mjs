import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { ESC, colorsOfCell, drawnTerminal, inkRowsBelow, monoFaceInkRatios, removeScratch } from './helpers.mjs';

after(removeScratch);

const FEED = `hello\r\nB ${ESC}[1mB${ESC}[0m\r\n\r\n\r\n\r\n`;
const BOLD_CELL = [2, 1];

describe("A fixture program's `ESC[1mB` draws B in the Bold face in the replica's Terminal tab, in light and in dark; the merge base draws it in Medium and fails, naming the cell", () => {
  for (const theme of ['light', 'dark']) {
    test(`#5371.5cadc0c4 in ${theme}, the replica's Terminal tab draws the B after ESC[1m with the ink of JetBrains Mono Bold's B, not Medium's or Regular's`, { timeout: 120 * 60_000 }, async () => {
      const { grid, hello, image } = await drawnTerminal(theme, FEED);
      const [row] = inkRowsBelow(image, hello, colorsOfCell(grid, ...BOLD_CELL));
      assert.equal(row?.glyphs.length, 2, `row 1 draws a plain B at cell (0, 1) and a bold B at cell (2, 1), two glyphs of ink: ${JSON.stringify(row?.glyphs ?? null)}`);
      const [plain, bold] = row.glyphs;
      const measured = bold.ink / plain.ink;
      const faces = monoFaceInkRatios('B');
      const nearest = faces.reduce((a, b) => (Math.abs(b.ratio - measured) < Math.abs(a.ratio - measured) ? b : a));
      const expected = faces.map((f) => `${f.name} ${f.ratio.toFixed(3)}`).join(', ');
      assert.equal(nearest.name, 'Bold', `cell (${BOLD_CELL.join(', ')}) "B" in ${theme}: its ink is ${measured.toFixed(3)} times the plain B's at cell (0, 1), which is JetBrains Mono ${nearest.name}'s B (the faces' outline areas over Regular's: ${expected}), not Bold's`);
    });
  }
});
