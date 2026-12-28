import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, ID, inverseProblems, lookColors, removeScratch, serveRepliesAfterFixture, showBinary } from './helpers.mjs';

after(removeScratch);

describe(CRITERION.ac2, () => {
  for (const theme of ['light', 'dark']) {
    test(`${ID.ac2} with the app in ${theme}, serve's cells reply gives a real program's inverse "XY" runs in the ${theme} look's terminal background on its default text, and its cell reply the same swap with attrs unchanged`, { timeout: 120 * 60_000 }, async () => {
      const { cells, cell } = await serveRepliesAfterFixture(showBinary(), theme);
      const want = lookColors(theme);
      const problems = inverseProblems(cells?.runs, theme, "serve's cells reply");
      const got = { fg: String(cell?.fg).toLowerCase(), bg: String(cell?.bg).toLowerCase(), attrs: cell?.attrs };
      if (got.fg !== want.bg || got.bg !== want.ink || JSON.stringify(got.attrs) !== '["inverse"]') {
        problems.push(`cell (0, 1) "X" in serve's cell reply: ${JSON.stringify(cell)}, not fg ${want.bg} and bg ${want.ink} with attrs ["inverse"]`);
      }
      assert.deepEqual(problems, []);
    });
  }
});
