import { afterEach, describe, expect, it } from 'vitest';
import { AC3, MINUTE, PLANT_RASTERIZES_EACH_DRAWN, cleanup, drawnAtScale, hubWithPanel, openApp, overRasterized, pictureOfDoc, rasterizedLines, showOnPanel, sizeAt, sizeOf, type Started } from '../1553/helpers.ts';
import { inkLineBoard } from './helpers.ts';

afterEach(cleanup, MINUTE);

const SCALES = [2, 1, 2, 1, 2];

async function seenAtBothScales(s: Started): Promise<{ rev: number; sizes: [number, string][] }> {
  const app = await openApp(s);
  await drawnAtScale(app, SCALES[0]!);
  const rev = await showOnPanel(s, inkLineBoard());
  const sizes: [number, string][] = [];
  for (const scale of SCALES) {
    const entries = await drawnAtScale(app, scale);
    if (entries.some((e) => e.doc === s.doc)) sizes.push([scale, sizeOf((await pictureOfDoc(s, entries, rev)).image)]);
  }
  app.close();
  return { rev, sizes };
}

describe(`${AC3} A revision seen at both scales rasterizes at most once per scale`, () => {
  it(`${AC3} a revision of the ink line an app takes at scales 2, 1, 2, 1, 2 is rasterized once at scale 2 and once at scale 1, each picture at its scale's size`, async () => {
    const s = await hubWithPanel();
    const { rev, sizes } = await seenAtBothScales(s);
    for (const scale of [2, 1]) expect(sizes.filter(([at]) => at === scale).map(([, size]) => size).at(0), `the picture handed over at scale ${scale}`).toBe(sizeAt(scale).join(' × '));
    expect(overRasterized(rasterizedLines(s), s.doc, rev, [2, 1])).toBeNull();
  }, 10 * MINUTE);

  it(`${AC3} a planted hub whose canvas core rasterizes the revision of the ink line at every canvas.drawn fails the bound, naming the count at each scale`, async () => {
    const s = await hubWithPanel(PLANT_RASTERIZES_EACH_DRAWN);
    const { rev } = await seenAtBothScales(s);
    const why = overRasterized(rasterizedLines(s), s.doc, rev, [2, 1]);
    expect(why, 'the planted hub rasterizes the revision more than once at a scale').not.toBeNull();
    expect(why).toMatch(/\b([2-9]|\d{2,}) times at scale 2\b/);
  }, 10 * MINUTE);
});
