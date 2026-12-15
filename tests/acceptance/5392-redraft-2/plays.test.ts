import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, useShow, useTemp, useWeb } from '../1042/helpers.ts';
import { STRIP_HEIGHTS, readStrips, stripFailures } from '../5328/helpers.ts';
import { AC, FLAT_HEIGHT, bundleWithoutFile, exportFlatPlate, exportHeightmapPlate, playedFrame } from './helpers.ts';

const show = useShow();
const temp = useTemp();
const web = useWeb();

describe(`${AC} a heightmap plate's web bundle plays in the web player with the heights it draws with in the app`, () => {
  it(`${AC} the exported bundle of a heightmap plate holds its heightmap, and the web player draws each strip's top edge at its heightmap height (5, 1, 7 and 3 m) within 0.4 m`, async () => {
    const root = temp();
    exportHeightmapPlate(show(), temp(), join(root, 'plate'));
    const bundle = await web.serve(root);
    const browser = await web.browser();
    const frame = await playedFrame(browser, `${bundle.origin}/plate/index.html`, 'the heightmap plate');
    if (typeof frame === 'string') return expect.fail(`the web player draws the heightmap plate: ${frame}`);
    expect(stripFailures(readStrips(frame, STRIP_HEIGHTS)), 'the played plate stands at the heightmap’s heights').toEqual([]);
  }, TIMEOUT);

  it(`${AC} planted twin: the strip reading tells the heightmap's heights from a flat 3 m plate played in the web player, and a bundle whose store lacks the heightmap doesn't play at its heights`, async () => {
    const root = temp();
    const evidence = temp();
    const sha = exportHeightmapPlate(show(), evidence, join(root, 'plate'));
    bundleWithoutFile(join(root, 'plate'), join(root, 'missing'), sha);
    exportFlatPlate(show(), temp(), join(root, 'flat'));
    const bundle = await web.serve(root);
    const browser = await web.browser();

    const flat = await playedFrame(browser, `${bundle.origin}/flat/index.html`, 'the flat plate');
    if (typeof flat === 'string') return expect.fail(`the web player draws the flat plate: ${flat}`);
    expect(stripFailures(readStrips(flat, [FLAT_HEIGHT, FLAT_HEIGHT, FLAT_HEIGHT, FLAT_HEIGHT])), 'the reading finds the flat plate at 3 m on every strip').toEqual([]);
    expect(stripFailures(readStrips(flat, STRIP_HEIGHTS)).map((f) => f.split(' at ')[0]), 'the flat plate fails the heightmap’s heights on strips 0, 1 and 2').toEqual(['strip 0', 'strip 1', 'strip 2']);

    const missing = await playedFrame(browser, `${bundle.origin}/missing/index.html`, 'the bundle without its heightmap');
    const missingFailures = typeof missing === 'string' ? [missing] : stripFailures(readStrips(missing, STRIP_HEIGHTS));
    expect(typeof missing === 'string' || missingFailures.length === 4, `a bundle whose store lacks the heightmap doesn't play or fails every strip: ${missingFailures.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
