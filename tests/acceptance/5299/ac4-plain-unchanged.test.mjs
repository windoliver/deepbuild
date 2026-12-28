import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { ATTRIBUTE_ROW, CRITERION, ESC, FIXTURE, ID, SIZE, cellsThroughCanvas, mergeBaseShowBinary, removeScratch, showBinary } from './helpers.mjs';

after(removeScratch);

const colored = (code) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `${ESC}[${code}${i}mc${i}${ESC}[0m`).join(' ');
const FEED = `${FIXTURE}\r\n${colored(3)}\r\n${colored(9)}\r\n${colored(4)}\r\n${ESC}[38;2;44;44;44m${ESC}[48;2;0;0;0mtrue${ESC}[0m plain`;

const plainRows = (reply) => ({
  bg: reply.bg,
  fg: reply.fg,
  rows: (reply.runs ?? []).map((row, y) => (y === ATTRIBUTE_ROW ? null : JSON.stringify(row))),
});

describe(CRITERION.ac4, () => {
  for (const theme of ['light', 'dark']) {
    test(`${ID.ac4} in ${theme}, the hub's cells reply gives every row without an attribute the merge base deep-show's runs, byte for byte`, { timeout: 180 * 60_000 }, async () => {
      const head = cellsThroughCanvas(showBinary(), FEED, theme);
      const { base, bin } = mergeBaseShowBinary();
      const then = cellsThroughCanvas(bin, FEED, theme);
      assert.equal(head.runs?.length, SIZE[1], `the hub's cells reply gives runs for each of the ${SIZE[1]} rows: ${JSON.stringify(head).slice(0, 300)}`);
      assert.deepEqual(plainRows(head), plainRows(then), `in ${theme}, the rows with no attribute keep the merge base ${base}'s runs`);
    });
  }
});
