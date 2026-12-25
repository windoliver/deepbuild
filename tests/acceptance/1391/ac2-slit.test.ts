import { describe, expect, it } from 'vitest';
import { SLIT_SIZE, slitDoc } from './fixtures.ts';
import {
  AC, LIT_ONLY_IN_THE_FINAL, TIMEOUT, failsNaming, finalCall, fmt, frameAt, framesOf, linearOf, none, runFinals, tileMapsOf, tileMeans, tileName, useDir, useGpu, writeJson,
  type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const REFERENCE = 4096;

function slitTiles(planted?: Planted): { failures: string[]; least: number } {
  const out = dir(); const doc = writeJson(out, 'slit', slitDoc());
  const shared = { size: SLIT_SIZE, match: LIT_ONLY_IN_THE_FINAL };
  const [reference] = runFinals(gpu(), out, [finalCall(doc, { ...shared, from: 1, path: { samples: REFERENCE, bounces: 1 } })]);
  const [stopped] = runFinals(gpu(), out, [finalCall(doc, { ...shared, path: { samples: REFERENCE, bounces: 1, stop: { noise: 0.025 } } })], planted);
  const means = (reply: JsonObject, n: number, what: string): number[] => tileMeans(linearOf(out, frameAt(framesOf(reply, what), n, what), SLIT_SIZE, what));
  const want = means(reference!, 1, 'the 4,096-sample reference'); const got = means(stopped!, 0, 'the stopped slit final');
  const maps = tileMapsOf(out, stopped!, 0, SLIT_SIZE, 'the stopped slit final');
  expect(Math.min(...want), 'light through the slit reaches every tile').toBeGreaterThan(0.05);
  return {
    failures: got.flatMap((g, k) => (Math.abs(g - want[k]!) <= 0.01 * want[k]! ? [] : [`${tileName(k, maps.columns)}: ${fmt(g)} after ${maps.samples[k]} samples against the reference's ${fmt(want[k]!)}, ${fmt(100 * (g / want[k]! - 1))}% off`])),
    least: maps.summary.min,
  };
}

describe(`${AC[2]} a small light through a slit is not left early`, () => {
  it(`${AC[2]} every 16 × 16 tile of the stopped final is within 1% of the 4,096-sample reference`, () => {
    none(slitTiles().failures, 'the stopped slit final against its reference');
  }, TIMEOUT);

  it(`${AC[2]} planted stop_on_tile_mean stops early, misses the light and fails, naming the tile`, () => {
    const { failures, least } = slitTiles('stop_on_tile_mean');
    expect(least, 'the tile-mean rule stops a tile early').toBeLessThan(REFERENCE);
    failsNaming(failures, ['tile ('], 'a final that stops on the tile mean');
  }, TIMEOUT);
});
