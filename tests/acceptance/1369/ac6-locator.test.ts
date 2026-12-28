import { describe, expect, it } from 'vitest';
import { prebuild, useTemp } from '../900/helpers.ts';
import { distanceToSegment, footprintCorners, type Xy } from './closed-forms.ts';
import { TILT, tiltedDoc } from './fixtures.ts';
import { AC, TIMEOUT, marksIn3d, none, plantedFails, points } from './helpers.ts';

prebuild();
const temp = useTemp();
const WITHIN_M = 0.5;
const ISSUE_CORNERS: Xy[] = [[-920.2, 267.9], [920.2, 267.9], [3434.4, 3732.1], [-3434.4, 3732.1]];

function footprint(planted?: string): Xy[] {
  const [rows] = marksIn3d(temp(), tiltedDoc(), ['loc'], [{ t: 0 }], planted);
  return points(rows!['loc']!['footprint'], 'loc.footprint');
}
function failures(got: Xy[]): string[] {
  const want = footprintCorners(TILT);
  const out: string[] = [];
  for (const c of want) {
    const near = Math.min(...got.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
    if (!(near <= WITHIN_M)) out.push(`the footprint of view cam has no corner within ${WITHIN_M} m of (${c[0].toFixed(1)}, ${c[1].toFixed(1)}): nearest ${near.toFixed(2)} m`);
  }
  for (const p of got) {
    const off = Math.min(...want.map((a, i) => distanceToSegment(p, a, want[(i + 1) % want.length]!)));
    if (off > WITHIN_M) out.push(`the footprint of view cam has a vertex (${p[0].toFixed(1)}, ${p[1].toFixed(1)}) ${off.toFixed(2)} m off the frame rays' quad`);
  }
  return out;
}

describe(`${AC[6]} the locator draws where the main view's frame rays meet the ground`, () => {
  it(`${AC[6]} that tilted camera, nadir at the origin looking along +y: the corners land at (±920.2, 267.9) and (±3,434.4, 3,732.1) m within 0.5 m`, () => {
    const want = footprintCorners(TILT);
    none(ISSUE_CORNERS.flatMap((c) => (Math.min(...want.map((w) => Math.hypot(w[0] - c[0], w[1] - c[1]))) <= 0.1 ? [] : [`no closed-form corner near the issue's (${c[0]}, ${c[1]})`])), 'the closed form against the issue\'s corners');
    const got = footprint();
    expect(got.length, 'the footprint is a polygon').toBeGreaterThanOrEqual(4);
    none(failures(got), 'the locator\'s footprint');
  }, TIMEOUT);

  it(`${AC[6]} the planted axis-aligned box fails, naming the view cam`, () => {
    plantedFails(failures(footprint('locator_axis_box')), 'view cam', 'locator_axis_box');
  }, TIMEOUT);
});
