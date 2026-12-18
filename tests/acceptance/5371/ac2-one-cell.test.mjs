import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { AFTER_BOLD_COL, BOLD_FILE, BOLD_ROW, BOLD_RUN, CRITERION, ID, PLAIN_ROW, REGULAR_FILE, cellRect, crop, driveBinary, oneCellProblems, readFace, removeScratch, tabAfterFixture } from './helpers.mjs';

after(removeScratch);

describe(CRITERION.ac2, () => {
  test(`${ID.ac2} every glyph of ${BOLD_FILE} advances 600/1000 em, as ${REGULAR_FILE}'s do`, () => {
    const [bold, regular] = [readFace(BOLD_FILE), readFace(REGULAR_FILE)];
    assert.deepEqual({ unitsPerEm: bold.unitsPerEm, advances: bold.advances }, { unitsPerEm: 1000, advances: [600] });
    assert.deepEqual(bold.advances, regular.advances);
  });

  test(`${ID.ac2} in the replica's Terminal tab each bold "B" sits in its own cell and the "B" after bold text starts at its cell as after plain text`, { timeout: 120 * 60_000 }, async () => {
    const { box, image } = await tabAfterFixture('dark', driveBinary());
    const boldCells = [];
    for (let x = BOLD_RUN[0] + 1; x < BOLD_RUN[1] - 1; x++) boldCells.push(crop(image, cellRect(box, x, BOLD_ROW)));
    const afterBold = crop(image, cellRect(box, AFTER_BOLD_COL, BOLD_ROW));
    const afterPlain = crop(image, cellRect(box, AFTER_BOLD_COL, PLAIN_ROW));
    assert.deepEqual(oneCellProblems(boldCells, afterBold, afterPlain), []);
  });

  test(`${ID.ac2} the one-cell check fails bold glyphs that drift across their cells, naming the cells`, () => {
    const at = (k) => Buffer.from([0, 0, 0, k, k, k]);
    const problems = oneCellProblems([at(1), at(1), at(2)], at(3), at(4));
    assert.equal(problems.length, 2);
    assert.match(problems[0], new RegExp(`^bold cell \\(${BOLD_RUN[0] + 3}, ${BOLD_ROW}\\)`));
    assert.match(problems[1], new RegExp(`^cell \\(${AFTER_BOLD_COL}, ${BOLD_ROW}\\)`));
  });
});
