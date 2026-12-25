import { describe, expect, it } from 'vitest';
import { CONE, CONE_GRID, HOLE_NAN, HOLE_NODATA, cellText, cellsAt, cone, gapCells, geotiff } from './fixtures.ts';
import { AC, TIMEOUT, contourBuild, none } from './helpers.ts';
import { contoursOf, pointText, type LonLat } from './shapes.ts';

const STEPS = 9;

describe(`${AC[5]} a hole in the heights breaks a line`, () => {
  it(`${AC[5]} on the cone with a nodata hole across its 1,000 m contour and a NaN hole across its 1,500 m one, each of those contours is one open line ending at its hole, and no vertex or segment lies inside a hole`, () => {
    const heights = cone(true);
    const g = CONE_GRID;
    const gap = gapCells(heights);
    const inGap = (p: LonLat): boolean => { const cells = cellsAt(g, p); return cells.length > 0 && cells.every(([c, r]) => gap.has(`${c},${r}`)); };
    const onGap = (p: LonLat): boolean => cellsAt(g, p).some(([c, r]) => gap.has(`${c},${r}`));
    const lines = contoursOf(contourBuild(geotiff(heights), CONE.interval, 'the holed cone').shapes, 'the holed cone');
    const failures: string[] = [];
    for (const line of lines) {
      line.points.forEach((p, i) => {
        if (inGap(p)) failures.push(`the ${line.elevation} m line ${line.key} has vertex ${i + 1} ${pointText(p)} inside the hole, in ${cellsAt(g, p).map(cellText).join(' and ')}`);
        const b = line.points[i + 1];
        if (!b) return;
        for (let k = 1; k <= STEPS; k++) {
          const q: LonLat = [p[0] + ((b[0] - p[0]) * k) / (STEPS + 1), p[1] + ((b[1] - p[1]) * k) / (STEPS + 1)];
          if (inGap(q)) { failures.push(`the ${line.elevation} m line ${line.key} joins across the hole from ${pointText(p)} to ${pointText(b)}`); break; }
        }
      });
    }
    for (const hole of [HOLE_NODATA, HOLE_NAN]) {
      const at = lines.filter((l) => l.elevation === hole.level);
      if (at.length !== 1) { failures.push(`the ${hole.level} m contour is ${at.length} lines, not one line broken by its hole`); continue; }
      const line = at[0]!;
      if (line.closed) { failures.push(`the ${hole.level} m contour ${line.key} closes across its hole`); continue; }
      for (const end of [line.points[0]!, line.points[line.points.length - 1]!]) {
        if (!onGap(end)) failures.push(`the ${hole.level} m contour ${line.key} ends at ${pointText(end)}, not at the edge of its hole`);
      }
    }
    expect(gap.size, 'the fixture\'s holes leave gap cells').toBeGreaterThan(0);
    none(failures, 'contours inside, across or not ending at the holes');
  }, TIMEOUT);
});
