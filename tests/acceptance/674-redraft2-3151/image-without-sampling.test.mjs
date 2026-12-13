import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { buildDeepShow, errorsOf, firstDifferingPixel, readCases, renderBack, rgbaOf } from './render-back.mjs';

const groups = readCases();

function assertDrawsAsOnTheBaseCommit(cases) {
  const drawn = renderBack(cases);
  cases.forEach((c, i) => {
    const { reply, png } = drawn[i];
    assert.deepEqual(errorsOf(reply), [], `${c.name}: render-back refused the document`);
    assert.equal(reply.outcome, 'presented', `${c.name}: render-back did not present a snapshot`);
    const golden = rgbaOf(Buffer.from(c.golden.png, 'base64'));
    assert.equal(firstDifferingPixel(golden, rgbaOf(png)), null, `${c.name}: an image without sampling draws differently from the base commit`);
  });
}

before(() => buildDeepShow());

test('an image without sampling drawn larger than its pixels, under each fit and a crop, renders back byte for byte as on the base commit', () => {
  assertDrawsAsOnTheBaseCommit(groups.drawn_larger);
});

test('an image without sampling drawn translucent, below half its size or at twice the document size, renders back byte for byte as on the base commit', () => {
  assertDrawsAsOnTheBaseCommit(groups.drawn_translucent_smaller_or_scaled);
});
