import { describe, expect, it } from 'vitest';
import {
  AC, MONO_TEN_PX, TIMEOUT, alongLabel, doc, line, pathLength, placements, rowIn, turnsOf, useRender, type Point, type Row,
} from './helpers.ts';

const render = useRender();

const NAME = 'Ridge Trail';
const runWidth = (row: Row): number => row.glyphs.filter((g) => g.copy === 0).reduce((s, g) => s + g.advance, 0);
const trail = (id: string, title: string, size: [number, number], points: Point[]) => doc(id, title, size, [
  line('trail', 'Ridge trail', points),
  alongLabel('trail-name', NAME, 'trail', {}, MONO_TEN_PX),
]);

const CORNERED: Point[] = [[60, 250], [210, 250], [210 + 150 * Math.cos(Math.PI / 3), 250 - 150 * Math.sin(Math.PI / 3)]];
const SWITCHBACKS: Point[] = Array.from({ length: 16 }, (_, k) => [60 + k * 40 * Math.SQRT1_2, 160 + (k % 2 === 0 ? 0 : -40 * Math.SQRT1_2)] as Point);
const straight = (length: number): Point[] => [[60, 120], [60 + length, 120]];

describe(`${AC[2]} a name takes a stretch whose glyphs turn at most max_bend, and folds with bend when none fits`, () => {
  it(`${AC[2]} on a 300 px path with a 120° corner at its middle, a 110 px label takes the 1/4 or 3/4 stretch with every adjacent-glyph turn at or under 30°`, () => {
    expect(pathLength(CORNERED), 'the path is 300 px, cornered at 150 px').toBeCloseTo(300, 9);
    const row = rowIn(placements(render(), trail('ridge-corner', 'A ridge trail with one 120° corner', [400, 320], CORNERED)), 'trail-name');
    expect(row.state, `trail-name is placed: ${row.reason ?? ''}`).toBe('placed');
    expect(Math.abs(runWidth(row) - 110), `the label is 110 px: its glyphs advance ${runWidth(row)} px`).toBeLessThanOrEqual(0.01);
    expect(['1/4', '3/4'], `the stretch taken, ${row.candidate}`).toContain(row.candidate);
    const turns = turnsOf(row.glyphs);
    expect(turns.length, 'the run has adjacent glyphs to compare').toBeGreaterThan(0);
    expect(turns.flatMap((t, k) => (t <= 30 ? [] : [`graphemes ${k} and ${k + 1} turn ${t}°`])), 'every adjacent-glyph turn is at or under 30°').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} on a path whose every stretch crosses a 90° switchback, the label folds with reason bend`, () => {
    expect(pathLength(SWITCHBACKS), 'the switchbacks run 600 px in 40 px legs').toBeCloseTo(600, 9);
    const row = rowIn(placements(render(), trail('ridge-switchbacks', 'A ridge trail of 40 px switchbacks', [560, 320], SWITCHBACKS)), 'trail-name');
    expect([row.state, row.reason], 'trail-name folds with reason bend').toEqual(['folded', 'bend']);
  }, TIMEOUT);
});

describe(`${AC[3]} a name wider than 0.9 of its path folds with too_long`, () => {
  it(`${AC[3]} a 110 px label folds with reason too_long on a 120 px path and places on a 124 px one`, () => {
    const fits = rowIn(placements(render(), trail('ridge-124', 'A ridge trail 124 px long', [300, 200], straight(124))), 'trail-name');
    expect(fits.state, `on 124 px, whose 0.9 is 111.6 px, the label places: ${fits.reason ?? ''}`).toBe('placed');
    expect(Math.abs(runWidth(fits) - 110), `the label is 110 px: its glyphs advance ${runWidth(fits)} px`).toBeLessThanOrEqual(0.01);
    const long = rowIn(placements(render(), trail('ridge-120', 'A ridge trail 120 px long', [300, 200], straight(120))), 'trail-name');
    expect([long.state, long.reason], 'on 120 px, whose 0.9 is 108 px, the label folds with reason too_long').toEqual(['folded', 'too_long']);
  }, TIMEOUT);
});
