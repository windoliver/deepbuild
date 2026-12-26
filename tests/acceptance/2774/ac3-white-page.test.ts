import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, drawn, finalCall, frameOf, linearOf, matte, none, pictureOf, useDir, useGpu, type JsonObject, type Planted } from './helpers.ts';
import { CATCHER, KEY_ABOVE_THE_HORIZON, SIZE, STRAIGHT_UP, ballOn, blocksWhere, catching, enough, fromAbove, key, meanOver, placeUnder } from './scene.ts';
import { over } from './pages.ts';

const gpu = useGpu();
const dir = useDir();
const underTwoLights = (id: string, material: JsonObject): JsonObject => ballOn(id, { material, ball: [0, 0, 0], lights: { key: key(0.5), above: fromAbove(0.5) } });

function failuresOnTheWhitePage(planted?: Planted): string[] {
  const out = dir(); const path = { samples: 256 };
  const calls = [underTwoLights('catcher-for-a-page', catching('shadow')), underTwoLights('white-ground', matte([1, 1, 1]))].map((doc) => finalCall(out, doc, { size: SIZE }, path));
  const [caught, real] = drawn(gpu(), out, calls, planted);
  const exported = pictureOf(out, frameOf(caught!, 'the catcher\'s final'), SIZE, 'the catcher\'s final'); const ground = linearOf(out, frameOf(real!, 'the white ground\'s final'), SIZE, 'the white ground\'s final');
  const half = blocksWhere((p) => placeUnder(KEY_ABOVE_THE_HORIZON, p) === 'shadow' && placeUnder(STRAIGHT_UP, p) === 'light');
  const open = blocksWhere((p) => placeUnder(KEY_ABOVE_THE_HORIZON, p) === 'light' && placeUnder(STRAIGHT_UP, p) === 'light');
  enough(half.length, 4, 'blocks inside the shadow'); enough(open.length, 20, 'blocks outside the shadow');
  const lit = meanOver(open.flatMap((b) => b.pixels), (x, y) => ground(x, y)[1]);
  expect(Math.abs(lit - 1), `the real ground is as white as the page where both lights reach it, ${lit}`).toBeLessThan(0.01);
  return [...half, ...open].flatMap(({ at, pixels }) => {
    const page = meanOver(pixels, (x, y) => over([1, 1, 1], exported(x, y))[1]); const expected = meanOver(pixels, (x, y) => ground(x, y)[1]);
    return Math.abs(page / expected - 1) <= 0.02 ? [] : [`${CATCHER}: the page reads ${page} for the real ground's ${expected} in the block at ${at.join(', ')}`];
  });
}

describe(`${AC[3]} a final exported as a PNG with alpha, over a white page`, () => {
  it(`${AC[3]} the page under the exported shadow is as light as a real white ground under the same two lights, within 2% on block means`, () => {
    none(failuresOnTheWhitePage(), 'the exported final over a white page');
  }, TIMEOUT);

  it(`${AC[3]} planted final_catch_alpha_on_display_values is off by the transfer curve and fails, naming the catcher`, () => {
    expect(failuresOnTheWhitePage('final_catch_alpha_on_display_values').join('\n'), 'the alpha of display values is seen').toContain(CATCHER);
  }, TIMEOUT);
});
