import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, ID, PLAIN_ROWS, SIZE, cellRect, crop, driveBinary, mergeBaseDriveBinary, removeScratch, rowDifferences, tabAfterFixture } from './helpers.mjs';

after(removeScratch);

const rows = ({ box, image }) => Array.from({ length: SIZE[1] }, (_, y) => crop(image, cellRect(box, 0, y, SIZE[0])));

describe(CRITERION.ac3, () => {
  for (const theme of ['light', 'dark']) {
    test(`${ID.ac3} in ${theme}, every Terminal tab row without an attribute draws the merge base deep-drive's pixels, byte for byte`, { timeout: 180 * 60_000 }, async () => {
      const head = await tabAfterFixture(theme, driveBinary());
      const { base, bin } = mergeBaseDriveBinary();
      const then = await tabAfterFixture(theme, bin);
      assert.deepEqual(head.box, then.box, `the grid's box is the merge base ${base}'s`);
      assert.deepEqual(rowDifferences(rows(head), rows(then), PLAIN_ROWS, theme), [], `against the merge base ${base}`);
    });
  }

  test(`${ID.ac3} the row comparison fails one changed byte, naming the row`, () => {
    const same = Array.from({ length: SIZE[1] }, () => Buffer.from([1, 2, 3]));
    const changed = same.map((b, y) => (y === 3 ? Buffer.from([1, 2, 4]) : b));
    assert.deepEqual(rowDifferences(changed, same, PLAIN_ROWS, 'light'), ["row 3 in light: its pixels differ from the merge base's"]);
  });
});
