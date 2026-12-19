import { describe, expect, it } from 'vitest';
import { prebuild, useTemp } from '../900/helpers.ts';
import { nadirBarPx } from './closed-forms.ts';
import { CENTRE_PX, nadirDoc } from './fixtures.ts';
import { AC, TIMEOUT, barOf, marksIn3d, spanOf } from './helpers.ts';

prebuild();
const temp = useTemp();

describe(`${AC[2]} a bar under a camera straight down`, () => {
  it(`${AC[2]} straight down at 1,000 m, 60° vertical field of view, 1920 × 1080: a 200 m bar draws 187.06 px within 0.5 px`, () => {
    const want = nadirBarPx(200);
    expect(want, 'the closed form: 200 m over 2 · 1,000 · tan 30° ÷ 1,080 m a px').toBeCloseTo(187.06, 2);
    const [rows] = marksIn3d(temp(), nadirDoc(), ['bar'], [{ t: 0 }]);
    const bar = barOf(rows!['bar']!, 'bar');
    expect(bar.km, 'the bar is 200 m').toBeCloseTo(0.2, 9);
    expect(bar.ends.every(([, y]) => Math.abs(y - CENTRE_PX[1]) < 0.01), `the bar lies on the frame's line through its anchor: ${JSON.stringify(bar.ends)}`).toBe(true);
    expect(Math.abs(spanOf(bar.ends) - want), `the 200 m bar draws ${spanOf(bar.ends)} px, want ${want}`).toBeLessThanOrEqual(0.5);
  }, TIMEOUT);
});
