import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { assets, document, renders } from './images.mjs';
import { decodeRgbaPng } from './png.mjs';
import { buildDeepShow, snapshotThroughRenderBack } from './render-back.mjs';

before(buildDeepShow);

function firstDifferentPixel(drawn, base) {
  for (let at = 0; at < base.rgba.length; at += 4) {
    if (!drawn.rgba.subarray(at, at + 4).equals(base.rgba.subarray(at, at + 4))) {
      const pixel = at / 4;
      return { x: pixel % base.width, y: Math.floor(pixel / base.width), drawn: [...drawn.rgba.subarray(at, at + 4)], base: [...base.rgba.subarray(at, at + 4)] };
    }
  }
  return null;
}

function imagesCovering(x, y, size) {
  const scale = size[0] / document.size[0];
  const [u, v] = [(x + 0.5) / scale, (y + 0.5) / scale];
  return Object.values(document.items)
    .filter(({ params: { box: [bx, by, bw, bh] } }) => u >= bx && u < bx + bw && v >= by && v < by + bh)
    .map(({ id }) => id);
}

for (const { golden, size } of renders) {
  test(`render-back draws a board of images without sampling at ${size.join(' × ')} px byte for byte as the base commit does`, () => {
    const { reply, png } = snapshotThroughRenderBack(document, size, assets);
    assert.equal(reply.outcome, 'presented', `render-back drew no snapshot: ${JSON.stringify(reply)}`);
    const drawn = decodeRgbaPng(png);
    const base = decodeRgbaPng(readFileSync(new URL(`./goldens/${golden}`, import.meta.url)));
    assert.deepEqual([drawn.width, drawn.height], [base.width, base.height]);
    const first = firstDifferentPixel(drawn, base);
    assert.equal(
      first,
      null,
      first && `pixel (${first.x}, ${first.y}) drew rgba ${first.drawn} where the base commit drew ${first.base}, under ${imagesCovering(first.x, first.y, size).join(', ') || 'no image'}`,
    );
  });
}
