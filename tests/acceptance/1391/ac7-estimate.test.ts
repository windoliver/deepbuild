import { describe, expect, it } from 'vitest';
import { EDGE_SIZE, EDGE_TILE, edgeDoc } from './fixtures.ts';
import {
  AC, LIT_ONLY_IN_THE_FINAL, TILE, TIMEOUT, failsNaming, finalCall, fmt, frameAt, framesOf, linearOf, luminance, none, runFinals, tileMapsOf, tileName, useDir, useGpu,
  writeJson, type JsonObject, type Planted, type Rgb32,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SAMPLES = 256;

function estimateFailures(planted?: Planted): string[] {
  const out = dir(); const doc = writeJson(out, 'edge', edgeDoc());
  const shared = { size: EDGE_SIZE, match: LIT_ONLY_IN_THE_FINAL }; const what = 'the shadow edge at 256 samples';
  const [reference] = runFinals(gpu(), out, [finalCall(doc, { ...shared, path: { samples: 65_536, bounces: 1 } })]);
  const [tested] = runFinals(gpu(), out, [finalCall(doc, { ...shared, path: { samples: SAMPLES, bounces: 1, stop: { noise: 1e-9, min: 64, every: 64 } } })], planted);
  const image = (reply: JsonObject, name: string): Rgb32 => linearOf(out, frameAt(framesOf(reply, name), 0, name), EDGE_SIZE, name);
  const want = image(reference!, 'the 65,536-sample reference'); const got = image(tested!, what); const maps = tileMapsOf(out, tested!, 0, EDGE_SIZE, what);
  const tile = tileName(EDGE_TILE, maps.columns); const left = (EDGE_TILE % maps.columns) * TILE; const top = Math.floor(EDGE_TILE / maps.columns) * TILE;
  let sum = 0; let lit = 0; let dark = 0;
  for (let y = top; y < top + TILE; y++) for (let x = left; x < left + TILE; x++) {
    const l = luminance(want, x, y);
    sum += Math.abs(Math.log(luminance(got, x, y) / l)); lit += l > 3 ? 1 : 0; dark += l < 1 ? 1 : 0;
  }
  expect(Math.min(lit, dark), `${tile} straddles the shadow's edge: ${lit} pixels lit, ${dark} in shadow`).toBeGreaterThan(20);
  expect(maps.samples[EDGE_TILE], `${tile} holds ${SAMPLES} samples`).toBe(SAMPLES);
  const actual = sum / TILE ** 2; const estimate = maps.error[EDGE_TILE]!;
  console.log(`${planted ?? 'the final'}: ${tile} estimates ${fmt(estimate)} against a true error of ${fmt(actual)}, ${fmt(estimate / actual)}×`);
  return estimate >= actual / 2 && estimate <= actual * 2 ? [] : [`${tile}: the estimate ${fmt(estimate)} is ${fmt(estimate / actual)}× the true error ${fmt(actual)}`];
}

describe(`${AC[7]} the two halves estimate a tile's true error`, () => {
  it(`${AC[7]} on a tile straddling a sharp shadow edge at 256 samples the estimate is within 2× of the error against a 65,536-sample reference`, () => {
    none(estimateFailures(), 'the error estimate on the shadow edge');
  }, TIMEOUT);

  it(`${AC[7]} planted halves_by_parity falls outside 2× and fails`, () => {
    failsNaming(estimateFailures('halves_by_parity'), ['tile (1, 1)'], 'halves split by parity');
  }, TIMEOUT);
});
