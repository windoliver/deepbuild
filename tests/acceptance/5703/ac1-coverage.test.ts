import { describe, expect, it } from 'vitest';
import { GLYPH, PLANT_NO_EDGE_COVERAGE, TRIANGLE, triangleAndGlyphProblems, useDeepGpu, useOut } from './helpers.ts';

const bin = useDeepGpu();
const out = useOut();

describe('AC1 #5703.371c1907 deep-shell covers the edges of a filled triangle and of a glyph drawn as its outline', () => {
  it('AC1 #5703.371c1907 a filled triangle whose edges lie off the pixel grid and a 120 px glyph, drawn by deep-shell, each have summed coverage within 2% of Vello CPU and a coverage centroid within 0.1 device px of it', () => {
    expect(triangleAndGlyphProblems(bin(), out())).toEqual([]);
  }, 600_000);

  it(`AC1 #5703.371c1907 deep-shell drawing paths with no edge coverage, as main does (--planted ${PLANT_NO_EDGE_COVERAGE}), fails the same reading, naming the triangle and the glyph`, () => {
    const problems = triangleAndGlyphProblems(bin(), out(), PLANT_NO_EDGE_COVERAGE);
    expect(problems.filter((p) => p.startsWith('BLOCKED')), 'every reading is there').toEqual([]);
    expect(problems.some((p) => p.startsWith(`${TRIANGLE}: `)), `the triangle is named: ${JSON.stringify(problems)}`).toBe(true);
    expect(problems.some((p) => p.startsWith(`${GLYPH}: `)), `the glyph is named: ${JSON.stringify(problems)}`).toBe(true);
  }, 600_000);
});
