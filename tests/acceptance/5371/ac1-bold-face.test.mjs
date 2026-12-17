import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { BOLD_CELL, BOLD_FILE, CRITERION, ID, MEDIUM_FILE, boldFaceProblems, cellRect, crop, driveWithFontsWithheld, readFace, removeScratch, tabAfterFixture } from './helpers.mjs';

after(removeScratch);

const boldCell = async (theme, withheld) => {
  const { box, image } = await tabAfterFixture(theme, driveWithFontsWithheld(withheld));
  return crop(image, cellRect(box, BOLD_CELL[0], BOLD_CELL[1]));
};

describe(CRITERION.ac1, () => {
  test(`${ID.ac1} the bundled ${BOLD_FILE} is JetBrains Mono at weight 700`, () => {
    assert.equal(readFace(BOLD_FILE).weight, 700);
  });

  for (const theme of ['light', 'dark']) {
    test(`${ID.ac1} in ${theme}, the Terminal tab draws the program's "B" after ESC[1m from ${BOLD_FILE}: withholding it changes the cell, withholding ${MEDIUM_FILE} does not`, { timeout: 120 * 60_000 }, async () => {
      const shots = { all: await boldCell(theme, null), withoutBold: await boldCell(theme, BOLD_FILE), withoutMedium: await boldCell(theme, MEDIUM_FILE) };
      assert.deepEqual(boldFaceProblems(shots, theme), []);
    });
  }

  test(`${ID.ac1} the bold-face check fails a cell drawn the same without ${BOLD_FILE}, naming the cell`, () => {
    const medium = Buffer.from([255, 255, 255, 0, 0, 0]);
    const regular = Buffer.from([255, 255, 255, 9, 9, 9]);
    const problems = boldFaceProblems({ all: medium, withoutBold: medium, withoutMedium: regular }, 'dark');
    assert.equal(problems.length, 2);
    assert.ok(problems.every((p) => p.startsWith(`cell (${BOLD_CELL[0]}, ${BOLD_CELL[1]}) "B" in dark`)), problems.join('\n'));
  });
});
