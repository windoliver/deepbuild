import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, arr, expectLight, failsNaming, fmt, frameAt, framesOf, isObject, linearRed, look, none, obj, patchMean, requireMetal, runWithRays,
  shown, useDir, useGpu, type JsonObject, type Plane, type Planted,
} from '../475/helpers.ts';
import { pixelOf, pointOf } from '../475/reference.ts';
import { PLATE, stripedPlateDoc, type Drawn } from './fixtures.ts';

const gpu = useGpu();
const dir = useDir();
const VIEW = PLATE.view;
const METRES_A_PIXEL = VIEW.width / VIEW.size[0];
const WIDTH_BAND = 0.01;

const drawCall = (d: Drawn, rays?: 'off'): JsonObject =>
  ({ call: 'view3d', doc: d.doc, assets: d.assets, look: look(), size: VIEW.size, class: 'export', frames: 1, capture: [0], targets: ['linear'], receipt: true, ...(rays ? { rays } : {}) });
const linearOf = (out: string, reply: JsonObject, what: string): Plane => linearRed(out, frameAt(framesOf(reply, what), 0, what), VIEW.size, what);
const readAt = (plane: Plane, x: number, y: number, r = 1): number => { const [px, py] = pixelOf(VIEW, x, y); return patchMean(plane, px, py, r); };
const pointName = (x: number, y: number): string => `x=${fmt(x)}, y=${fmt(y)}`;
const gapName = (x: number, y: number): string => `the gap's centre at ${pointName(x, y)}`;
const stripeName = (x: number, y: number): string => `the stripe's centre at ${pointName(x, y)}`;

function darkRunWidths(plane: Plane, y: number, full: number): number[] {
  const row = Math.round(pixelOf(VIEW, 0, y)[1]);
  const widths: number[] = [];
  let run = 0;
  for (let px = 0; px < VIEW.size[0]; px++) {
    const [x] = pointOf(VIEW, px, row);
    if (x < PLATE.scanFrom || x > PLATE.scanTo) continue;
    if (plane.at(px, row) < 0.5 * full) run++;
    else if (run > 0) { widths.push(run * METRES_A_PIXEL); run = 0; }
  }
  if (run > 0) widths.push(run * METRES_A_PIXEL);
  return widths;
}

function stripeFailures(planted?: Planted): string[] {
  const out = dir();
  const d = stripedPlateDoc(out, false);
  const [on, off] = runWithRays(gpu(), out, [drawCall(d), drawCall(d, 'off')], planted);
  expectLight(on!, 'rays', 'the striped plate drawn with rays');
  expectLight(off!, 'without_history', 'the striped plate drawn with rays off');
  const rays = linearOf(out, on!, 'the striped plate with rays');
  const maps = linearOf(out, off!, 'the striped plate with rays off');
  const full = readAt(rays, ...PLATE.openFloor, 4);
  const failures: string[] = [];
  const matches = (name: string, x: number, y: number): void => {
    const r = readAt(rays, x, y); const m = readAt(maps, x, y);
    if (!(Math.abs(r - m) <= 0.01 * full)) failures.push(`${name}: rays read ${fmt(r / full)} of the full sun and the same frame with rays off ${fmt(m / full)}, within 1% wanted`);
  };
  matches(`the open floor at ${pointName(...PLATE.openFloor)}`, ...PLATE.openFloor);
  for (const y of PLATE.rows) {
    for (const x of PLATE.stripeCentres) {
      const share = readAt(rays, x, y) / full;
      if (!(share <= 0.01)) failures.push(`${stripeName(x, y)} takes ${fmt(share)} of the full sun, no direct sun wanted`);
      matches(stripeName(x, y), x, y);
    }
    for (const x of PLATE.gapCentres) {
      const share = readAt(rays, x, y) / full;
      if (!(Math.abs(share - 1) <= 0.01)) failures.push(`${gapName(x, y)} takes ${fmt(share)} of the full sun, 1 within 1% wanted`);
      matches(gapName(x, y), x, y);
    }
    const widths = darkRunWidths(rays, y, full);
    if (widths.length !== 4 || widths.some((w) => Math.abs(w - PLATE.stripeWidth) > WIDTH_BAND)) {
      failures.push(`the row y=${fmt(y)} under the plate shows ${widths.length} shadow stripes, ${widths.map(fmt).join(', ')} m wide; four ${PLATE.stripeWidth} m wide wanted`);
    }
  }
  return failures;
}

describe(`${AC[7]} rays honor a material operator's discards`, () => {
  it(`${AC[7]} under a sun straight down with rays on, a 1 m plate 1 m above the floor whose operator discards where fract(4 × u) < 0.5 casts four 0.125 m stripes with no direct sun at their centres and the full sun within 1% at the gaps' centres, matching the frame with rays off`, () => {
    requireMetal();
    none(stripeFailures(), 'the striped plate with rays');
  }, TIMEOUT);

  it(`${AC[7]} a second plate whose discard reads screen_uv keeps the sun's shadow map with rays on, and the receipt names that plate and the reason`, () => {
    requireMetal();
    const out = dir();
    const [reply] = runWithRays(gpu(), out, [drawCall(stripedPlateDoc(out, true))]);
    framesOf(reply!, 'the uv plate and the screen_uv plate');
    const receipt = obj(reply!['receipt'], 'the uv plate and the screen_uv plate: the receipt');
    const kept = arr(receipt['maps_kept'], 'the receipt\'s maps_kept').filter(isObject);
    expect(
      kept.some((k) => k['light'] === 'sun' && k['item'] === 'screen_plate' && k['reason'] === 'discard_if_reads_view'),
      `the receipt names the sun's map kept for screen_plate, whose discard reads screen_uv: ${shown(receipt)}`,
    ).toBe(true);
  }, TIMEOUT);

  it(`${AC[7]} a planted candidate test that ignores discard_if casts a solid shadow and fails, naming the point`, () => {
    requireMetal();
    const failures = stripeFailures('candidate_ignores_discard');
    failsNaming(failures, PLATE.rows.flatMap((y) => PLATE.gapCentres.map((x) => `${gapName(x, y)} takes`)), 'the planted candidate_ignores_discard');
  }, TIMEOUT);
});
