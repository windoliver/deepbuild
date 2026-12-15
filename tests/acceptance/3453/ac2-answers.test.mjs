import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import {
  CRITERION, EMPTY, ID, QUERY_BG, QUERY_FG, answerProblems, askThroughServe, drawnCell, lookColors, removeScratch, showBinary, withReplica,
} from './helpers.mjs';

after(removeScratch);

describe(CRITERION.ac2, () => {
  test(`${ID.ac2} in the replica in dark, the program's OSC 11 ; ? and OSC 10 ; ? read back the ground and the default text the Terminal tab draws, the dark look's`, { timeout: 120 * 60_000 }, async () => {
    const { read, item } = await withReplica('dark', async (r) => {
      const opened = await r.write('hello');
      const tab = await r.openTerminalTab();
      return { read: opened + (await r.write(`${QUERY_BG}${QUERY_FG}`)), item: tab };
    });
    const drawn = { bg: drawnCell(item, EMPTY[0], EMPTY[1])?.bg ?? 'nothing named', ink: drawnCell(item, 0, 0)?.fg ?? 'nothing named' };
    assert.deepEqual([...answerProblems(read, lookColors('dark'), "the dark look's"), ...answerProblems(read, drawn, "what the tab draws, its")], []);
  });

  test(`${ID.ac2} a real program on a PTY in a session's terminal on serve, with the app in dark, reads back the dark look's terminal background and ink, the colors serve draws its empty cell and its text in`, { timeout: 120 * 60_000 }, async () => {
    const got = await askThroughServe(showBinary(), { appearance: 'dark' }, `hello${QUERY_BG}${QUERY_FG}`);
    const drawn = { bg: String(got.empty?.bg ?? 'nothing named').toLowerCase(), ink: String(got.text?.fg ?? 'nothing named').toLowerCase() };
    assert.deepEqual([...answerProblems(got.read, lookColors('dark'), "the dark look's"), ...answerProblems(got.read, drawn, "what serve draws, its")], []);
  });
});
