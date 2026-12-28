import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, alongLabel, byGrapheme, doc, failsNaming, line, placements, rowIn, useRender, type Point, type Row } from './helpers.ts';

const render = useRender();

const TEXT = 'Silver River';
const GRAPHEMES = [...TEXT];
const EAST_TO_WEST: Point[] = [[560, 200], [440, 188], [320, 204], [200, 192], [80, 200]];
const RIVER = doc('silver-river-westward', 'Silver River, its line drawn from east to west', [640, 320], [
  line('river', 'Silver River', EAST_TO_WEST, 'accent'),
  alongLabel('river-name', TEXT, 'river'),
]);

const named = (k: number): string => `grapheme ${k} ("${GRAPHEMES[k]}")`;

function readingFailures(row: Row): string[] {
  if (row.state !== 'placed') return [`river-name folded with reason ${row.reason ?? 'none'}`];
  const glyphs = byGrapheme(row.glyphs);
  const out = glyphs.filter((g) => !(Math.abs(g.angle) <= 90)).map((g) => `${named(g.grapheme)} is turned ${g.angle}°, past ±90°`);
  const first = glyphs.find((g) => g.grapheme === 0);
  if (!first) return [`${named(0)} is not drawn`, ...out];
  const leftOfIt = glyphs.filter((g) => g.grapheme !== 0 && !(g.center[0] > first.center[0]));
  if (leftOfIt.length) out.unshift(`${named(0)}, centred at x ${first.center[0]}, is not leftmost: ${leftOfIt.map((g) => `${named(g.grapheme)} at x ${g.center[0]}`).join(', ')}`);
  return out;
}

describe(`${AC[1]} a name along a right-to-left line reads left to right, upright`, () => {
  it(`${AC[1]} on a polyline drawn right to left, "Silver River" places with its first grapheme leftmost and every glyph within ±90°`, () => {
    const row = rowIn(placements(render(), RIVER), 'river-name');
    expect(row.state, `river-name is placed: ${row.reason ?? ''}`).toBe('placed');
    const drawn = new Set(row.glyphs.map((g) => g.grapheme));
    expect(GRAPHEMES.flatMap((c, k) => (c !== ' ' && !drawn.has(k) ? [named(k)] : [])), 'every letter of the name is drawn').toEqual([]);
    expect(readingFailures(row), 'the run reads left to right with every glyph upright').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a planted per-glyph flip turns each glyph upright in the line's order and fails, naming the first glyph`, () => {
    const row = rowIn(placements(render(), RIVER, 'flips_each_glyph'), 'river-name');
    failsNaming(readingFailures(row), named(0), 'flips_each_glyph');
  }, TIMEOUT);
});
