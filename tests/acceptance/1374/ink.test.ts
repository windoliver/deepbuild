import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, accepted, alongLabel, answers, doc, inkRunsAbove, line, readPng, useDir, useRender, type Point } from './helpers.ts';

const render = useRender();
const dir = useDir();

const LINE_Y = 150;
const STRAIGHT: Point[] = [[40, LINE_Y], [600, LINE_Y]];
const RIVER = doc('silver-river-straight', 'Silver River along a straight line', [640, 240], [
  line('river', 'Silver River', STRAIGHT, 'accent'),
  alongLabel('river-name', 'Silver River', 'river', {}, { font_size: 24 }),
]);

function spacingFailures(planted?: string): string[] {
  const out = join(dir(), 'river.png');
  accepted(answers(render(), 'raster', [{ out, doc: RIVER, look: 'clean', t: 0, ...(planted ? { planted } : {}) }])[0], `raster of the straight river${planted ? ` with planted ${planted}` : ''}`);
  const { runs, gaps } = inkRunsAbove(readPng(out), LINE_Y - 2);
  if (runs.length !== 11) return [`the name has ${runs.length} ink runs, not 11: ${runs.map(([a, b]) => `${a}–${b}`).join(', ')}`];
  const word = gaps[5]!;
  const letters = gaps.filter((_, k) => k !== 5);
  const widest = Math.max(...letters);
  return word >= 2 * widest ? [] : [`the word gap is ${word} px, under 2 × the largest letter gap, ${widest} px (gaps ${gaps.join(', ')})`];
}

describe(`${AC[6]} a name along a straight line is set by its advances, so its letters and words read apart`, () => {
  it(`${AC[6]} on a straight path "Silver River" draws 11 ink runs, and its word gap is at least 2 × its largest letter gap`, () => {
    expect(spacingFailures(), 'the drawn name\'s ink runs and gaps').toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} a planted layout spaced by glyph centers fails the same measure`, () => {
    expect(spacingFailures('spaced_by_centers').length, 'the planted spaced_by_centers fails the ink-run measure').toBeGreaterThan(0);
  }, TIMEOUT);
});
