import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, boxCenter, classedDoc, expectDrawnIn, keyOf, passes, rasterOf, readPng, shownText, useRender, useTemp,
} from './helpers.ts';

const render = useRender();
const temp = useTemp('missing');
const ID = AC[3];

describe(`${ID} the missing key shows even where no row is missing`, () => {
  it(`${ID} a table with no null or NaN row still lists, labels and draws the missing key`, () => {
    const bin = render();
    const doc = classedDoc('left', ['a', 'b', 'c', 'd', 'e'], [20, 100, 200, 400, 800]);
    passes(bin, doc, 'a classed map with no missing row');
    const entry = keyOf(bin, doc, 'cls').find((e) => e.id === 'cls#missing');
    expect(entry, 'the key lists cls#missing').toBeDefined();
    expect(entry!.role, 'the missing key takes the missing role').toBe('nodata');
    const drawn = rasterOf(bin, doc, temp(), 'no-missing');
    expect(shownText(drawn.answer, 'cls#missing', 'the classed map'), 'the missing key\'s label').toBe('No data');
    const image = readPng(drawn.out);
    const [x, y] = boxCenter(entry!.box);
    expect(x >= 0 && y >= 0 && x < image.width && y < image.height, `the missing swatch ${entry!.box.join(' ')} is inside the ${image.width} × ${image.height} frame`).toBe(true);
    expectDrawnIn(image, [x, y], 'nodata', 'the missing key\'s swatch');
  }, TIMEOUT);
});
