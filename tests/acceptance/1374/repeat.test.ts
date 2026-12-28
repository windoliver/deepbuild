import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, alongLabel, copiesOf, doc, line, placements, rowIn, unionOf, useRender, type Glyph, type JsonObject, type Point,
} from './helpers.ts';

const render = useRender();

const ROAD: Point[] = [[50, 150], [2050, 150]];
const road = (more: JsonObject[] = []): JsonObject => doc('river-road', 'River Road, a 2,000 px line named every 400 px', [2100, 300], [
  line('road', 'River Road', ROAD),
  alongLabel('road-name', 'River Road', 'road', { repeat: { every: 400 } }),
  ...more,
]);

const firstGlyph = (copy: Glyph[]): Point => {
  const g = copy.find((x) => x.grapheme === 0);
  expect(g, `each copy draws grapheme 0; one holds graphemes ${copy.map((x) => x.grapheme).join(', ')}`).toBeDefined();
  return g!.center;
};
function copiesAlong(more: JsonObject[] = []): { at: Point; glyphs: Glyph[] }[] {
  const row = rowIn(placements(render(), road(more)), 'road-name');
  expect(row.state, `road-name is placed: ${row.reason ?? ''}`).toBe('placed');
  return copiesOf(row.glyphs).map((glyphs) => ({ at: firstGlyph(glyphs), glyphs })).sort((a, b) => a.at[0] - b.at[0]);
}
const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe(`${AC[5]} repeat names a long line every so often, and a collision removes only the copy it hits`, () => {
  it(`${AC[5]} repeat every 400 px on a 2,000 px line places 5 copies 400 px apart within 1 px`, () => {
    const copies = copiesAlong();
    expect(copies.length, 'the line carries 5 copies of its name').toBe(5);
    const apart = copies.slice(1).map((c, k) => distance(c.at, copies[k]!.at));
    expect(apart.flatMap((d, k) => (Math.abs(d - 400) <= 1 ? [] : [`copies ${k} and ${k + 1} are ${d} px apart`])), 'each copy is 400 px from the one before, within 1 px').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a mark over the middle copy removes that copy only, and the other four keep their places`, () => {
    const before = copiesAlong();
    expect(before.length, 'the line carries 5 copies before the mark is added').toBe(5);
    const hit = before[2]!;
    const mill: JsonObject = { id: 'mill', kind: 'rect@1', name: 'Mill', params: { box: unionOf(hit.glyphs.map((g) => g.box)), paint: { fill: { role: 'muted' } } } };
    const after = copiesAlong([mill]);
    expect(after.length, 'four copies remain once the mark hits one').toBe(4);
    const kept = [0, 1, 3, 4].map((k) => before[k]!.at);
    const moved = kept.filter((p) => !after.some((c) => distance(c.at, p) <= 0.01));
    expect(moved.map((p) => `the copy at (${p.join(', ')}) moved or went`), 'the four copies the mark misses keep their places').toEqual([]);
    expect(after.filter((c) => distance(c.at, hit.at) <= 0.01).length, 'the copy the mark hits is gone').toBe(0);
  }, TIMEOUT);
});
