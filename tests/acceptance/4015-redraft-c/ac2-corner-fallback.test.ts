import { expect, it } from 'vitest';
import { FPS, REACHED, SOUGHT_FROM, interiorCornerDoc, type Light, type Lit } from './corner.ts';
import {
  AC2, SDF_FALLBACK, TIMEOUT, drawnFrames, fmt, lastAt, linearOf, look, luminance, none, normalOf, pixelHash, receiptLight, runWithRayQueriesWithheld, shown, useDir, useGpu, writeJson,
  type JsonObject, type Pixels, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [321, 241];
const CENTER_COLUMNS = [159, 160, 161];
const EXPORT_SAMPLES = 4;
const FLOOR_NORMAL_Y = 0.8;
const LEAST_FLOOR_ROWS = 60;
const EDGE_ROWS_LEFT_OUT = 2;
const BANDS = 8;
const LEAST_PROBE_LUMINANCE = 0.01;
const STEP_SLACK = 0.01;
const MOST_RATIO = 1.01;
const MOST_CORNER_RATIO = 0.95;
const LEAST_CORNER_TO_FAR_GAP = 0.05;

function renderBack(out: string, light: Light, lit: Lit, fields: JsonObject): JsonObject {
  return {
    call: 'view3d', class: 'render_back', doc: writeJson(out, `${light}-${lit}`, interiorCornerDoc(SIZE, light, lit)), look: look(EXPORT_SAMPLES),
    size: SIZE, fps: FPS, receipt: true, ...fields,
  };
}

function floorRowsTowardCamera(normal: Pixels): number[] {
  const isFloor = (y: number): boolean => CENTER_COLUMNS.every((x) => normal(x, y)[1] > FLOOR_NORMAL_Y);
  let first = SIZE[1];
  while (first > 0 && isFloor(first - 1)) first -= 1;
  return Array.from({ length: SIZE[1] - first }, (_, i) => first + i);
}

function rowLuminance(image: Pixels, y: number): number {
  return CENTER_COLUMNS.reduce((sum, x) => sum + luminance(image(x, y)), 0) / CENTER_COLUMNS.length;
}

function ratiosFromCornerOutward(fallback: Pixels, probeOnly: Pixels, rows: readonly number[]): { ratios: number[]; probe: number[] } {
  const kept = rows.slice(EDGE_ROWS_LEFT_OUT);
  const bands = Array.from({ length: BANDS }, (_, b) => kept.slice(Math.floor((b * kept.length) / BANDS), Math.floor(((b + 1) * kept.length) / BANDS)));
  const mean = (image: Pixels, band: readonly number[]): number => band.reduce((sum, y) => sum + rowLuminance(image, y), 0) / band.length;
  const probe = bands.map((band) => mean(probeOnly, band));
  return { ratios: bands.map((band, b) => mean(fallback, band) / probe[b]!), probe };
}

function darkeningProblems(ratios: readonly number[], probe: readonly number[]): string[] {
  const problems: string[] = [];
  probe.forEach((l, b) => { if (!(l >= LEAST_PROBE_LUMINANCE)) problems.push(`band ${b}: probe-only luminance ${fmt(l)} is under ${LEAST_PROBE_LUMINANCE}, so the sky does not light the floor`); });
  ratios.forEach((r, b) => { if (!(r <= MOST_RATIO)) problems.push(`band ${b}: the fallback is ${fmt(r)} × probe-only, brighter than probe-only shading`); });
  for (let b = 1; b < ratios.length; b++) {
    if (!(ratios[b]! >= ratios[b - 1]! - STEP_SLACK)) problems.push(`band ${b}: the ratio ${fmt(ratios[b]!)} falls below band ${b - 1}'s ${fmt(ratios[b - 1]!)} moving away from the corner, so the darkening is not monotonic`);
  }
  if (!(ratios[0]! <= MOST_CORNER_RATIO)) problems.push(`the band at the corner is ${fmt(ratios[0]!)} × probe-only, not darkened to ${MOST_CORNER_RATIO} or below`);
  if (!(ratios[0]! <= ratios.at(-1)! - LEAST_CORNER_TO_FAR_GAP)) problems.push(`the corner band (${fmt(ratios[0]!)}) is not at least ${LEAST_CORNER_TO_FAR_GAP} darker than the farthest band (${fmt(ratios.at(-1)!)}), so the occlusion does not follow the corner`);
  return problems;
}

it(`${AC2} with ray queries withheld, the interior corner's floor darkens toward the corner monotonically against probe-only shading, and its receipt reads light: sdf_fallback`, () => {
  const out = dir();
  const still: JsonObject = { from: 0, frames: 1, capture: [0], targets: ['linear', 'normal'] };
  const [fallbackReply, probeReply] = runWithRayQueriesWithheld(gpu(), out, [
    renderBack(out, 'sdf_fallback_asked', 'sky_alone', still),
    renderBack(out, 'probe_only', 'sky_alone', still),
  ]);
  const fallbackFrame = lastAt(drawnFrames(fallbackReply!, 'the corner with rays auto'), 0, 'the corner with rays auto');
  const probeFrame = lastAt(drawnFrames(probeReply!, 'the probe-only corner'), 0, 'the probe-only corner');
  expect(receiptLight(fallbackReply!, 'the corner with rays auto'), 'the corner drawn with ray queries withheld: receipt.light').toBe(SDF_FALLBACK);
  expect(receiptLight(probeReply!, 'the probe-only corner'), `the probe-only corner (rays: off) draws without the SDF fallback: receipt.light is ${shown(receiptLight(probeReply!, 'the probe-only corner'))}`).not.toBe(SDF_FALLBACK);
  const rows = floorRowsTowardCamera(normalOf(out, probeFrame, SIZE, 'the probe-only corner'));
  expect(rows.length, `the image's middle columns show the floor from the corner to the bottom edge on at least ${LEAST_FLOOR_ROWS} rows`).toBeGreaterThanOrEqual(LEAST_FLOOR_ROWS);
  expect(floorRowsTowardCamera(normalOf(out, fallbackFrame, SIZE, 'the corner with rays auto')), 'both frames show the floor on the same rows').toEqual(rows);
  const { ratios, probe } = ratiosFromCornerOutward(linearOf(out, fallbackFrame, SIZE, 'the corner with rays auto'), linearOf(out, probeFrame, SIZE, 'the probe-only corner'), rows);
  console.log(`${AC2}: fallback ÷ probe-only luminance from the corner outward: ${ratios.map(fmt).join(', ')}`);
  none(darkeningProblems(ratios, probe), 'the SDF fallback against probe-only shading along the floor from the corner');
}, TIMEOUT);

it(`${AC2} with ray queries withheld, the interior corner at 2.5 s, as a lamp passes, has one pixel hash played from 0 and sought from 5 s, and each receipt reads light: sdf_fallback`, () => {
  const out = dir();
  const [played, sought] = runWithRayQueriesWithheld(gpu(), out, [
    renderBack(out, 'sdf_fallback_asked', 'sky_and_passing_lamp', { from: 0, frames: REACHED + 1, capture: [0, REACHED], targets: ['final'] }),
    renderBack(out, 'sdf_fallback_asked', 'sky_and_passing_lamp', { from: SOUGHT_FROM, frames: 2, seeks: [{ after: SOUGHT_FROM, to: REACHED }], capture: [REACHED], targets: ['final'] }),
  ]);
  const playedFrames = drawnFrames(played!, 'the corner played from 0');
  const soughtFrames = drawnFrames(sought!, 'the corner sought from 5 s');
  expect(receiptLight(played!, 'the corner played from 0'), 'the corner played from 0: receipt.light').toBe(SDF_FALLBACK);
  expect(receiptLight(sought!, 'the corner sought from 5 s'), 'the corner sought from 5 s: receipt.light').toBe(SDF_FALLBACK);
  const atStart = pixelHash(lastAt(playedFrames, 0, 'the corner played from 0'), 'frame 0 played');
  const playedHash = pixelHash(lastAt(playedFrames, REACHED, 'the corner played from 0'), 'frame 25 played');
  const soughtHash = pixelHash(lastAt(soughtFrames, REACHED, 'the corner sought from 5 s'), 'frame 25 sought');
  expect(playedHash, 'the lamp has moved between 0 and 2.5 s, so frame 25 differs from frame 0').not.toBe(atStart);
  expect(soughtHash, 'at 2.5 s the corner sought from 5 s hashes as it does played from 0').toBe(playedHash);
}, TIMEOUT);
