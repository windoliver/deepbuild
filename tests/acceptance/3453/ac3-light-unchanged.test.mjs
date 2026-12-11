import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import {
  CRITERION, ESC, ID, QUERY_BG, QUERY_FG, askThroughServe, cellsThroughCanvas, mergeBaseShowBinary, removeScratch, showBinary, shown, trueColorBytes,
} from './helpers.mjs';

after(removeScratch);

const FEED = `hello\r\n${ESC}[31mred${ESC}[0m ${ESC}[94mblue${ESC}[0m ${trueColorBytes()}`;

describe(CRITERION.ac3, () => {
  test(`${ID.ac3} in light, the hub's cells reply to a session's Terminal tab, the cells serve draws and a real program's two answers are byte-equal to the merge base's deep-show`, { timeout: 180 * 60_000 }, async () => {
    const head = showBinary();
    const { base, bin } = mergeBaseShowBinary();
    assert.deepEqual(cellsThroughCanvas(head, FEED), cellsThroughCanvas(bin, FEED), `the hub's cells reply to the session's Terminal tab, as the app reads it, equals the merge base ${base}'s`);
    const [now, then] = [await askThroughServe(head, { appearance: 'light' }, `hello${QUERY_BG}${QUERY_FG}`), await askThroughServe(bin, { appearance: 'light' }, `hello${QUERY_BG}${QUERY_FG}`)];
    assert.equal(shown(now.read), shown(then.read), `the program's two answers are the merge base ${base}'s, byte for byte`);
    assert.deepEqual([now.empty, now.text], [then.empty, then.text], `serve draws the empty cell and the text cell as the merge base ${base} does`);
  });
});
