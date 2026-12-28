import { describe, expect, it } from 'vitest';
import { CELL_KM, CONE, cone, geotiff, haversineKm } from './fixtures.ts';
import { AC, TIMEOUT, contourBuild, none } from './helpers.ts';
import { contoursOf, pointText } from './shapes.ts';

const LEVEL = 1000;
const RADIUS_KM = (CONE.apex - LEVEL) / CONE.perKm;

describe(`${AC[1]} the contours of a cone`, () => {
  it(`${AC[1]} on a cone of apex 2,000 m falling 10 m per km, the 1,000 m contour is one closed ring around the apex whose every vertex lies within one cell (${CELL_KM.toFixed(3)} km) of 100 km from it`, () => {
    const lines = contoursOf(contourBuild(geotiff(cone(false)), CONE.interval, 'the cone').shapes, 'the cone');
    const at = lines.filter((l) => l.elevation === LEVEL);
    expect(at.length, `the cone has one 1,000 m contour; the asset's elevations are ${[...new Set(lines.map((l) => l.elevation))].sort((a, b) => a - b).join(', ') || 'none'}`).toBe(1);
    const ring = at[0]!;
    expect(ring.closed, `the 1,000 m contour ${ring.key} closes: it runs from ${pointText(ring.points[0]!)} to ${pointText(ring.points[ring.points.length - 1]!)}`).toBe(true);
    const failures = ring.points.flatMap((p) => {
      const off = Math.abs(haversineKm(CONE.apexAt, p) - RADIUS_KM);
      return off <= CELL_KM ? [] : [`vertex ${pointText(p)} lies ${haversineKm(CONE.apexAt, p).toFixed(3)} km from the apex, ${off.toFixed(3)} km off 100 km`];
    });
    none(failures, 'the 1,000 m contour\'s vertices off the 100 km circle by more than one cell');
    let turned = 0;
    ring.points.slice(1).forEach((b, i) => {
      const a = ring.points[i]!;
      let d = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      turned += d;
    });
    expect(Math.round(Math.abs(turned) / (2 * Math.PI)), `the 1,000 m contour goes once around the apex; it turns ${(turned / (2 * Math.PI)).toFixed(3)} times`).toBe(1);
  }, TIMEOUT);
});
