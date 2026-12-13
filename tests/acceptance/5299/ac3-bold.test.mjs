import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, FIXTURE, ID, boldProblems, cellsThroughCanvas, removeScratch, showBinary, tabRunsAfterFixture } from './helpers.mjs';

after(removeScratch);

describe(CRITERION.ac3, () => {
  test(`${ID.ac3} the replica's Terminal tab names the program's "B" after ESC[1m in a run of its own ending "bold"`, { timeout: 120 * 60_000 }, async () => {
    const runs = await tabRunsAfterFixture('dark');
    assert.deepEqual(boldProblems(runs, "the Terminal tab's cells@1 item"), []);
  });

  test(`${ID.ac3} the hub's cells reply to a session's Terminal tab names the program's "B" after ESC[1m in a run of its own ending "bold"`, { timeout: 120 * 60_000 }, async () => {
    const reply = cellsThroughCanvas(showBinary(), FIXTURE, 'light');
    assert.deepEqual(boldProblems(reply.runs, "the hub's cells reply from deep-show run"), []);
  });
});
