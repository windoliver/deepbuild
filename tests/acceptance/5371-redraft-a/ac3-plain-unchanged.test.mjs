import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { drawnTerminal, mergeBaseDriveBinary, removeScratch } from './helpers.mjs';

after(removeScratch);

const FEED = [
  'hello',
  'The quick brown fox jumps over 0123456789',
  '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~',
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklm',
  'nopqrstuvwxyz $ ',
].join('\r\n');

function terminalPixels({ image, hello }) {
  const [hx, hy, , hh] = hello.bounds;
  const x0 = Math.max(0, hx - hh);
  const y0 = Math.max(0, hy - hh);
  const x1 = Math.min(image.w, hx + 30 * hh);
  const y1 = Math.min(image.h, hy + 12 * hh);
  const rows = [];
  for (let y = y0; y < y1; y++) rows.push(image.px.subarray((y * image.w + x0) * 4, (y * image.w + x1) * 4));
  return { rect: [x0, y0, x1, y1], rows };
}

describe('Text with no attribute draws byte for byte as on the merge base', () => {
  for (const theme of ['light', 'dark']) {
    test(`#5371.f8064202 in ${theme}, the replica's Terminal tab draws rows of plain text in the same pixels as the merge base's replica`, { timeout: 180 * 60_000 }, async () => {
      const head = terminalPixels(await drawnTerminal(theme, FEED));
      const { base, bin } = mergeBaseDriveBinary();
      const then = terminalPixels(await drawnTerminal(theme, FEED, bin));
      assert.deepEqual(head.rect, then.rect, `the Terminal tab's rows sit where the merge base ${base} draws them`);
      const differing = [];
      head.rows.forEach((row, i) => {
        for (let x = 0; x < row.length / 4; x++) if (row.compare(then.rows[i], x * 4, x * 4 + 4, x * 4, x * 4 + 4) !== 0) differing.push([head.rect[0] + x, head.rect[1] + i]);
      });
      assert.equal(differing.length, 0, `in ${theme}, ${differing.length} pixels of the plain rows differ from the merge base ${base}'s, the first at ${JSON.stringify(differing[0] ?? null)}`);
    });
  }
});
