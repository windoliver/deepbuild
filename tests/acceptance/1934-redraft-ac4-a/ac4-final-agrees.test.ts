import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, finalCall, fmt, idsOf, linearOf, none, realtimeCall, runTraced, useDir, useGpu, type Ids, type Picture, type Planted } from '../2773/helpers.ts';
import { PLATE, TWIN, plateBesideItsTwin } from './fixtures.ts';

const AC4 = 'AC4 #1934.3a096386';
const SAMPLES = 4096;
const EDGE_PX = 3;
const RASTER_OVER_TWIN = new Map([[0, 0.96], [60, 0.93], [80, 0.59]]);
const EMISSION_OUTSIDE_THE_COAT = 'final_emission_outside_coat' as string as Planted;

const gpu = useGpu();
const dir = useDir();
interface Reading { degrees: number; raster: number; rasterTwin: number; traced: number }

function regionMean(picture: Picture, ids: Ids, part: string): number {
  let [sum, count] = [0, 0];
  for (let y = EDGE_PX; y < picture.height - EDGE_PX; y++) {
    for (let x = EDGE_PX; x < picture.width - EDGE_PX; x++) {
      if (![-EDGE_PX, EDGE_PX].every((dy) => [-EDGE_PX, EDGE_PX].every((dx) => ids(x + dx, y + dy) === part))) continue;
      sum += (picture.at(x, y, 0) + picture.at(x, y, 1) + picture.at(x, y, 2)) / 3;
      count++;
    }
  }
  return sum / count;
}

function readingsAt(angles: readonly number[], planted?: Planted): Reading[] {
  const out = dir();
  const scenes = angles.map((degrees) => plateBesideItsTwin(out, degrees));
  const replies = runTraced(gpu(), out, scenes.flatMap((scene) => [realtimeCall(scene), finalCall(scene, { samples: SAMPLES })]), planted);
  return angles.map((degrees, k) => {
    const [drawn, final, size] = [replies[2 * k]!, replies[2 * k + 1]!, scenes[k]!.size];
    const ids = idsOf(out, drawn, `raster at ${degrees}°`);
    const raster = linearOf(out, drawn, size, `raster at ${degrees}°`);
    const traced = linearOf(out, final, size, `the path-traced final at ${degrees}°`);
    return { degrees, raster: regionMean(raster, ids, PLATE), rasterTwin: regionMean(raster, ids, TWIN), traced: regionMean(traced, ids, PLATE) };
  });
}

const within = (share: number, read: number, asked: number): boolean => Math.abs(read / asked - 1) <= share;
const finalsOff = (readings: readonly Reading[]): string[] => readings.filter((r) => !within(0.01, r.traced, r.raster))
  .map((r) => `the path-traced final at ${r.degrees}°: ${PLATE} reads ${fmt(r.traced)}, ${fmt(r.traced / r.raster)} × raster's ${fmt(r.raster)}, not within 1%`);
const rastersOff = (readings: readonly Reading[]): string[] => readings.filter((r) => !within(0.01, r.raster / r.rasterTwin, RASTER_OVER_TWIN.get(r.degrees)!))
  .map((r) => `raster at ${r.degrees}°: ${PLATE} reads ${fmt(r.raster / r.rasterTwin)} of ${TWIN}, not ${RASTER_OVER_TWIN.get(r.degrees)} within 1%`);

describe(`${AC4} a glowing plate under a clear coat, path traced and in raster`, () => {
  it(`${AC4} at 0°, 60° and 80° the plate's region mean in a 512² final of 4,096 samples is within 1% of raster's, where raster reads 0.960, 0.930 and 0.590 of the uncoated twin`, () => {
    const readings = readingsAt([...RASTER_OVER_TWIN.keys()]);
    none([...rastersOff(readings), ...finalsOff(readings)], 'the plate in the final against raster');
  }, TIMEOUT);

  it(`${AC4} a planted tracer that leaves emission outside the coat reads 1.69 × raster at 80° and fails, naming the path`, () => {
    const readings = readingsAt([80], EMISSION_OUTSIDE_THE_COAT);
    failsNaming(finalsOff(readings), 'the path-traced final at 80°', '--planted final_emission_outside_coat');
    const [at80] = readings;
    expect(within(0.02, at80!.traced / at80!.raster, 1.69), `the planted final reads ${fmt(at80!.traced / at80!.raster)} × raster at 80°, not 1.69 within 2%`).toBe(true);
  }, TIMEOUT);
});
