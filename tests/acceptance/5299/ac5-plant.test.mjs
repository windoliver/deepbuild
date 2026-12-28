import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, ID, inverseProblems, removeScratch, tabRunsAfterFixture } from './helpers.mjs';

after(removeScratch);

const PLANT = 'grid-ignores-attributes';

describe(CRITERION.ac5, () => {
  test(`${ID.ac5} the planted grid ${PLANT} fails the first criterion's check in dark, naming the cell`, { timeout: 120 * 60_000 }, async () => {
    const problems = inverseProblems(await tabRunsAfterFixture('dark', PLANT), 'dark', "the Terminal tab's cells@1 item");
    assert.ok(problems.some((p) => p.startsWith('cell (0, 1) "X"')), `the planted grid fails, naming cell (0, 1) "X": ${JSON.stringify(problems)}`);
  });
});
