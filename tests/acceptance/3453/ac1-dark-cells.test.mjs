import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, ID, cellProblems, lookColors, removeScratch, withReplica } from './helpers.mjs';

after(removeScratch);

describe(CRITERION.ac1, () => {
  test(`${ID.ac1} the replica launched in dark draws the Terminal tab's empty cell on the dark look's terminal background and "hello" in the dark ink`, { timeout: 120 * 60_000 }, async () => {
    const problems = await withReplica('dark', async (r) => {
      await r.write('hello');
      return cellProblems(await r.openTerminalTab(), lookColors('dark'), 'dark');
    });
    assert.deepEqual(problems, []);
  });
});
