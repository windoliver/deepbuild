import { describe, expect, it } from 'vitest';
import {
  AC, MONO_TEN_PX, TIMEOUT, alongLabel, arc, doc, failsNaming, line, overlap, pathLength, placements, rowIn, show, useRender, type Point, type Row,
} from './helpers.ts';

const render = useRender();

const CENTER: Point = [400, 400];
const ARC_LENGTH = 130;
const halfSpanDeg = (radius: number): number => ((ARC_LENGTH / 2 / radius) * 180) / Math.PI;
const ridge = (radius: number): Point[] => arc(CENTER, radius, 225 - halfSpanDeg(radius), 225 + halfSpanDeg(radius), 16);
const INNER = ridge(200);
const OUTER = ridge(260);
const IDS = ['inner-ridge-name', 'outer-ridge-name'];
const RIDGES = doc('nested-ridges', 'Two curved ridges, one inside the other', [480, 420], [
  line('inner-ridge', 'Inner ridge', INNER),
  line('outer-ridge', 'Outer ridge', OUTER),
  alongLabel('inner-ridge-name', 'Ridge Trail', 'inner-ridge', {}, MONO_TEN_PX),
  alongLabel('outer-ridge-name', 'Long Ridge', 'outer-ridge', {}, MONO_TEN_PX),
]);

const foldedOf = (rows: Record<string, Row>): string[] => IDS.filter((id) => rowIn(rows, id).state !== 'placed').map((id) => `${id} folded with reason ${rowIn(rows, id).reason ?? 'none'}`);

describe(`${AC[4]} occupancy marks each glyph's box, so curved names whose run boxes overlap both place`, () => {
  it(`${AC[4]} two curved labels whose run boxes overlap and whose glyph boxes don't are both placed`, () => {
    expect(Math.min(pathLength(INNER), pathLength(OUTER)) * 0.9, 'each ridge is long enough for its name').toBeGreaterThan(110);
    const rows = placements(render(), RIDGES);
    expect(foldedOf(rows), 'both curved labels are placed').toEqual([]);
    const [inner, outer] = IDS.map((id) => rowIn(rows, id));
    expect(overlap(inner!.box!, outer!.box!), `the run boxes overlap: ${show(inner!.box)} and ${show(outer!.box)}`).toBe(true);
    const touching = inner!.glyphs.flatMap((a) => outer!.glyphs.filter((b) => overlap(a.box, b.box)).map((b) => `inner grapheme ${a.grapheme} ${show(a.box)} and outer grapheme ${b.grapheme} ${show(b.box)}`));
    expect(touching, 'no glyph box of one overlaps a glyph box of the other').toEqual([]);
    expect(new Set(inner!.glyphs.map((g) => Math.round(g.angle))).size, 'the inner name curves: its glyphs turn').toBeGreaterThan(1);
  }, TIMEOUT);

  it(`${AC[4]} a planted run-box occupancy drops one of the two and fails, naming it`, () => {
    const rows = placements(render(), RIDGES, 'run_box_occupancy');
    const dropped = IDS.filter((id) => rowIn(rows, id).state === 'folded');
    expect(dropped.length, 'the planted occupancy drops exactly one of the two').toBe(1);
    failsNaming(foldedOf(rows), dropped[0]!, 'run_box_occupancy');
  }, TIMEOUT);
});
