import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, failsNaming, finalCall, fmt, idsOf, linearOf, none, realtimeCall, runTraced, useDir, useGpu, type Ids, type Picture, type Planted,
} from '../2773/helpers.ts';
import { BARE, COATED, coatedPlateBesideItsBareTwin } from './glowing-plates.ts';

const AC4 = 'AC4 #1934.3a096386';
const OUTSIDE_THE_COAT = 'final_emission_outside_coat';
const SAMPLES = 4096;
const EDGE_PX = 2;
const LEAVES_THE_COAT = [{ angle: 0, share: 0.96 }, { angle: 60, share: 0.93 }, { angle: 80, share: 0.59 }];
type View = (typeof LEAVES_THE_COAT)[number];
interface Reading extends View { raster: number; rasterTwin: number; final: number }

const gpu = useGpu();
const dir = useDir();
const withinOnePercent = (read: number, asked: number): boolean => Math.abs(read / asked - 1) <= 0.01;

function regionMean(picture: Picture, ids: Ids, part: string): number {
  let sum = 0; let count = 0;
  for (let y = EDGE_PX; y < picture.height - EDGE_PX; y++) for (let x = EDGE_PX; x < picture.width - EDGE_PX; x++) {
    const inside = ids(x, y) === part && [-EDGE_PX, EDGE_PX].every((dy) => [-EDGE_PX, EDGE_PX].every((dx) => ids(x + dx, y + dy) === part));
    if (inside) for (const c of [0, 1, 2]) { sum += picture.at(x, y, c); count += 1; }
  }
  return sum / count;
}

function platesRead(views: View[], planted?: typeof OUTSIDE_THE_COAT): Reading[] {
  const out = dir();
  const drawn = views.map(({ angle }) => coatedPlateBesideItsBareTwin(out, angle));
  const calls = drawn.flatMap((d) => [realtimeCall(d), finalCall(d, { samples: SAMPLES })]);
  const replies = runTraced(gpu(), out, calls, planted as string | undefined as Planted | undefined);
  return views.map((view, k) => {
    const { size } = drawn[k]!; const [rasterReply, finalReply] = [replies[2 * k]!, replies[2 * k + 1]!];
    const [rasterFrame, finalFrame] = [`the raster frame at ${view.angle}°`, `the path-traced final at ${view.angle}°`];
    const ids = idsOf(out, rasterReply, rasterFrame); const raster = linearOf(out, rasterReply, size, rasterFrame);
    return {
      ...view, raster: regionMean(raster, ids, COATED), rasterTwin: regionMean(raster, ids, BARE),
      final: regionMean(linearOf(out, finalReply, size, finalFrame), ids, COATED),
    };
  });
}

const rasterOffTheRule = (readings: Reading[]): string[] => readings.flatMap(({ angle, share, raster, rasterTwin }) => (withinOnePercent(raster / rasterTwin, share) ? []
  : [`the raster frame at ${angle}°: ${COATED} reads ${fmt(raster / rasterTwin)} of ${BARE}, over 1% from ${share}`]));
const finalOffTheRaster = (readings: Reading[]): string[] => readings.flatMap(({ angle, raster, final }) => (withinOnePercent(final, raster) ? []
  : [`the path-traced final at ${angle}°: ${COATED} reads ${fmt(final)}, ${fmt(final / raster)} × the raster frame's ${fmt(raster)}, over 1% apart`]));

describe(`${AC4} a glowing plate under coat: 1, in raster and in a final at 512² and 4,096 samples`, () => {
  it(`${AC4} the final's plate is within 1% of raster's at 0°, 60° and 80°, where raster dims it to 0.960, 0.930 and 0.590 of its bare twin`, () => {
    const readings = platesRead(LEAVES_THE_COAT);
    none([...rasterOffTheRule(readings), ...finalOffTheRaster(readings)], 'the coated plates');
  }, TIMEOUT);

  it(`${AC4} a planted tracer that leaves emission outside the coat reads 1.69 × raster at 80°, naming the path-traced final`, () => {
    const readings = platesRead(LEAVES_THE_COAT.filter(({ angle }) => angle === 80), OUTSIDE_THE_COAT);
    none(rasterOffTheRule(readings), `raster under --planted ${OUTSIDE_THE_COAT}`);
    failsNaming(finalOffTheRaster(readings), 'the path-traced final at 80°', `--planted ${OUTSIDE_THE_COAT}`);
    const times = readings[0]!.final / readings[0]!.raster;
    expect(withinOnePercent(times, 1.69), `the planted final reads ${fmt(times)} × raster at 80°, and 1.69 within 1% is asked`).toBe(true);
  }, TIMEOUT);
});
