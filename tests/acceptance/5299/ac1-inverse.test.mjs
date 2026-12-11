import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, ID, inverseProblems, removeScratch, tabRunsAfterFixture } from './helpers.mjs';

after(removeScratch);

describe(CRITERION.ac1, () => {
  for (const theme of ['light', 'dark']) {
    test(`${ID.ac1} in ${theme}, the replica's Terminal tab draws the program's inverse "XY" in the ${theme} look's terminal background on its default text`, { timeout: 120 * 60_000 }, async () => {
      const runs = await tabRunsAfterFixture(theme);
      assert.deepEqual(inverseProblems(runs, theme, "the Terminal tab's cells@1 item"), []);
    });
  }
});
