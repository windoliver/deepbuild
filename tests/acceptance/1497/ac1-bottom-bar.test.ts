import { describe, expect, it } from 'vitest';
import { TIMEOUT, bottomBarProblems, draw, line, needsMac, page, scratch, shapedGlyphs, useBin } from './helpers.ts';

const AC1 = '#1497.96ae5838 (AC1)';
const bin = useBin('deep-canvas-render');
const dir = scratch('ac1');
const EEEE = page('eeee-1497', [80, 30], [{ id: 'label', text: 'EEEE', pos: [8.37, 6.1] }]);

describe(`${AC1} still text at display scale 1 lands its baseline on a whole device pixel`, () => {
  it(`${AC1} a 13 u label of EEEE at a fractional origin draws each E's bottom bar as one pixel row, the row on the baseline, at 90% of peak coverage or more, in the live frame at scale 1`, () => {
    needsMac();
    const glyphs = shapedGlyphs(bin(), dir, EEEE, 'label', 1);
    expect(glyphs.length, 'the label shapes to four glyphs').toBe(4);
    const [frame] = draw(bin(), 'render', [line(dir, EEEE, 1)], 'the EEEE label');
    expect(bottomBarProblems(frame!.image, glyphs, 1, 'the live frame at scale 1')).toEqual([]);
  }, TIMEOUT);
});
