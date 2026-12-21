import { describe, expect, it } from 'vitest';
import { HOUSE_CAM, HOUSE_PLATES, HOUSE_SIZE, houseDoc, shadowOf } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, fmt, frameAt, framesOf, idsOf, linearOf, none, project, realtimeCall, runFinals, sub, useDir, useGpu, windowMean,
  writeJson, type Planted, type Rgb32,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const OUTSIDE = new Set(['floor_b', 'curb_b_e', 'curb_b_n', 'curb_b_s', 'ground']);

function finalHouse(planted?: Planted): { failures: string[]; img: Rgb32 } {
  const out = dir();
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'house', houseDoc()), { path: { samples: 1024 }, size: HOUSE_SIZE, store: sub(out, 'store') })], planted);
  const frame = frameAt(framesOf(reply!, 'the house final'), 0, 'the house final');
  const img = linearOf(out, frame, HOUSE_SIZE, 'the house final'); const ids = idsOf(out, frame, 'the house final');
  let lit = 0; let worst = 0; let seen = 0;
  for (let y = 0; y < HOUSE_SIZE[1]; y++) for (let x = 0; x < HOUSE_SIZE[0]; x++) {
    const id = ids(x, y);
    if (id === null || !OUTSIDE.has(id)) continue;
    seen += 1;
    const v = Math.max(img.at(x, y, 0), img.at(x, y, 1), img.at(x, y, 2));
    if (!(v === 0)) { lit += 1; worst = Math.max(worst, v); }
  }
  expect(seen, 'the next room\'s floor is in frame').toBeGreaterThan(5000);
  return { failures: lit ? [`the light lamp, whose receivers are room A, lights ${lit} pixels outside room A, the brightest at ${fmt(worst)}`] : [], img };
}
function shadows(img: Rgb32): { casts: number; passes: number } {
  return { casts: windowMean(img, project(HOUSE_CAM, shadowOf(HOUSE_PLATES.casts)), 2), passes: windowMean(img, project(HOUSE_CAM, shadowOf(HOUSE_PLATES.passes)), 2) };
}

describe(`${AC[14]} a lamp's receivers and casters hold in the final`, () => {
  it(`${AC[14]} a lamp whose receivers are its own room contributes 0 to every pixel outside that room at 1,024 samples, and its casters hold as in raster light`, () => {
    const { failures, img } = finalHouse();
    none(failures, 'the house final');
    const out = dir();
    const [realtime] = runFinals(gpu(), out, [realtimeCall(writeJson(out, 'house', houseDoc()), { size: HOUSE_SIZE })]);
    const raster = shadows(linearOf(out, frameAt(framesOf(realtime!, 'the house in real time'), 0, 'the house in real time'), HOUSE_SIZE, 'the house in real time'));
    const traced = shadows(img);
    for (const [what, s] of [['raster light', raster], ['the final', traced]] as const) {
      expect(s.passes, `in ${what} the floor under the plate that casts no shadow is lit`).toBeGreaterThan(0.01);
      expect(s.casts, `in ${what} the caster's umbra reads under a tenth of the floor its non-caster twin leaves lit (${fmt(s.casts)} against ${fmt(s.passes)})`).toBeLessThan(0.1 * s.passes);
    }
  }, TIMEOUT);

  it(`${AC[14]} planted receivers_on_light_samples_only lets BSDF rays that hit the lamp light the next room and fails, naming the light`, () => {
    failsNaming(finalHouse('receivers_on_light_samples_only').failures, ['lamp'], 'a final that filters receivers only on light-sampled paths');
  }, TIMEOUT);
});
