import { describe, expect, it } from 'vitest';
import { ANY_MATCH, FOV, GRID, HD, MAPPING, drawing, finalFields, grid, type Through } from './fixtures.ts';
import { AC, failsNaming, linearPlane, none, requireMetal, runGpu, runWithRays, useBin, useDir, type JsonObject } from './helpers.ts';
import { misplaced, placedAgainst, type Placed } from './lens.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
function placed(through: Through, frame: JsonObject, run: typeof runGpu, what: string): Placed[] {
  requireMetal();
  const out = dir();
  const [reply] = run(gpu(), out, [drawing(out, grid(through), { targets: ['linear'], ...frame })]);
  return placedAgainst(linearPlane(out, reply!, HD, what), GRID, MAPPING, FOV);
}
const RING = GRID.filter((p) => p.off === 30);
function flatViewFails(found: Placed[], what: string): void {
  failsNaming(misplaced(found), 'right_30', what);
  none(RING.flatMap(({ id }) => {
    const nearer = found.find((p) => p.id === id)!.nearerTheCentre;
    return Math.abs(nearer - 78.7) <= 1 ? [] : [`${what} puts ${id} ${nearer.toFixed(1)} px nearer the center, not 78.7 px`];
  }), 'the points 30° off the axis through the flat view');
}
const FINAL = finalFields(64, ANY_MATCH);

describe(`${AC[1]} nineteen glowing points through a 96° stereographic lens`, () => {
  it(`${AC[1]} in the real-time frame every point's centroid lies within 1 px of r = 2f·tan(θ ÷ 2) along its spoke, 283.9, 577.8 and 893.1 px from the center`, () => {
    expect(GRID.length).toBe(19);
    none(misplaced(placed({ mapping: MAPPING }, {}, runGpu, 'the real-time grid')), 'the points of the real-time frame');
  });

  it(`${AC[1]} in the final every point's centroid lies within 1 px of the same places`, () => {
    none(misplaced(placed({ mapping: MAPPING }, FINAL, runWithRays, 'the final grid')), 'the points of the final');
  });

  it(`${AC[1]} a camera that draws the flat view, in real time and in a final, puts the 30° points 78.7 px nearer the center and fails, naming the point`, () => {
    flatViewFails(placed({}, {}, runGpu, 'the flat real-time grid'), 'the flat real-time frame');
    flatViewFails(placed({}, FINAL, runWithRays, 'the flat final grid'), 'the flat final');
  });
});
