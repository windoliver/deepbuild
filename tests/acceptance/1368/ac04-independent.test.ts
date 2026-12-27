import { describe, expect, it } from 'vitest';
import { bumps, geotiff, reading, valuesSha } from './fixtures.ts';
import { AC, TIMEOUT, contourBuild, none } from './helpers.ts';
import { contoursOf } from './shapes.ts';

const SHARE = 0.005;

describe(`${AC[4]} the contours match a pinned independent run`, () => {
  it(`${AC[4]} on the bumps fixture, ring count and total length match contourpy 1.3.3's reading (reference.json) within 0.5%`, () => {
    const r = reading();
    expect([r.tool, r.version], 'the reference is contourpy 1.3.3\'s reading').toEqual(['contourpy', '1.3.3']);
    const heights = bumps(r);
    expect(valuesSha(heights), 'the regenerated heights are the ones the reference read').toBe(r.heights_sha256);
    const lines = contoursOf(contourBuild(geotiff(heights), r.interval, 'the bumps').shapes, 'the bumps');
    const levels = [...new Set(lines.map((l) => l.elevation))].sort((a, b) => a - b);
    expect(levels, 'the contours are at the reference\'s levels').toEqual(r.levels);
    const ours = r.per_level.map(({ level }) => {
      const at = lines.filter((l) => l.elevation === level);
      const length = at.reduce((s, l) => s + l.points.slice(1).reduce((t, b, i) => t + Math.hypot(b[0] - l.points[i]![0], b[1] - l.points[i]![1]), 0), 0);
      return { level, lines: at.length, closed: at.filter((l) => l.closed).length, length };
    });
    const table = r.per_level.map((want, i) => `${want.level} m: ${ours[i]!.lines} lines (${ours[i]!.closed} closed), ${ours[i]!.length.toFixed(5)}°; reference ${want.lines} (${want.closed}), ${want.length_deg.toFixed(5)}°`).join('\n    ');
    const total = { lines: ours.reduce((s, x) => s + x.lines, 0), closed: ours.reduce((s, x) => s + x.closed, 0), length: ours.reduce((s, x) => s + x.length, 0) };
    const off = (got: number, want: number): number => Math.abs(got - want) / want;
    const failures: string[] = [];
    if (off(total.closed, r.total.closed) > SHARE) failures.push(`${total.closed} closed rings, reference ${r.total.closed}`);
    if (off(total.lines, r.total.lines) > SHARE) failures.push(`${total.lines} contours in all, reference ${r.total.lines}`);
    if (off(total.length, r.total.length_deg) > SHARE) failures.push(`total length ${total.length.toFixed(5)}°, reference ${r.total.length_deg.toFixed(5)}°, ${(100 * off(total.length, r.total.length_deg)).toFixed(3)}% off`);
    none(failures.length ? [...failures, `by level:\n    ${table}`] : [], 'the bumps against the reference, past 0.5%');
  }, TIMEOUT);
});
