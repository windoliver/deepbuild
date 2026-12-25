import { describe, expect, it } from 'vitest';
import { SADDLE_GRID, SADDLE_INTERVAL, cellText, cellsAt, fourCrossingCells, geotiff, onGridEdge, saddles } from './fixtures.ts';
import { AC, TIMEOUT, contourBuild, none } from './helpers.ts';
import { contoursOf, pointText } from './shapes.ts';

describe(`${AC[3]} saddles are resolved, never skipped`, () => {
  it(`${AC[3]} on a field of saddles every contour closes or ends at the grid's edge, and every four-crossing cell holds its level's contour; a build that skips four-crossing cells leaves an open end and fails, naming the cell`, () => {
    const heights = saddles();
    const g = SADDLE_GRID;
    const valuesSorted = [...heights.values].sort((a, b) => a - b);
    const [lo, hi] = [valuesSorted[0]!, valuesSorted[valuesSorted.length - 1]!];
    const levels: number[] = [];
    for (let k = Math.floor(lo / SADDLE_INTERVAL) + 1; k * SADDLE_INTERVAL < hi; k++) levels.push(k * SADDLE_INTERVAL);
    const saddleCells = levels.flatMap((level) => fourCrossingCells(heights, level).map((cell) => ({ level, cell })));
    expect(saddleCells.length, 'the fixture has four-crossing cells').toBeGreaterThan(100);

    const lines = contoursOf(contourBuild(geotiff(heights), SADDLE_INTERVAL, 'the saddles').shapes, 'the saddles');
    const failures: string[] = [];
    for (const line of lines) {
      if (line.closed) continue;
      for (const end of [line.points[0]!, line.points[line.points.length - 1]!]) {
        if (onGridEdge(g, end)) continue;
        failures.push(`the ${line.elevation} m line ${line.key} ends at ${pointText(end)}, inside the grid, on ${cellsAt(g, end).map(cellText).join(' and ')}`);
      }
    }
    const touched = new Set(lines.flatMap((line) => line.points.flatMap((p) => cellsAt(g, p).map(([c, r]) => `${line.elevation}|${c},${r}`))));
    for (const { level, cell } of saddleCells) {
      if (!touched.has(`${level}|${cell[0]},${cell[1]}`)) failures.push(`no ${level} m contour runs through the four-crossing ${cellText(cell)}`);
    }
    none(failures, 'open ends inside the grid and skipped four-crossing cells');
  }, TIMEOUT);
});
