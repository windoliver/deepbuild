import { describe, expect, it } from 'vitest';
import { prebuild, useTemp } from '../900/helpers.ts';
import { centreGroundBarPx, tiltedRatio } from './closed-forms.ts';
import { TILT, tiltedDoc } from './fixtures.ts';
import { AC, TIMEOUT, marksIn3d, num, obj, points, show, spanOf, str } from './helpers.ts';

prebuild();
const temp = useTemp();

describe(`${AC[3]} a tilted camera refuses the flat bar and draws the ground bar`, () => {
  it(`${AC[3]} tilted 45° from nadir: the flat bar is refused with geo.scale_varies naming a ratio of 3.73, and the 200 m ground_bar at the frame's center draws 132.27 px across within 0.5 px`, () => {
    const ratio = tiltedRatio(TILT);
    const across = centreGroundBarPx(200, TILT);
    expect(ratio, 'the closed form: cos 15° ÷ cos 75°').toBeCloseTo(3.73, 2);
    expect(across, 'the closed form: 200 m × the focal length in px ÷ 1,414.21 m').toBeCloseTo(132.27, 2);
    const [rows] = marksIn3d(temp(), tiltedDoc(), ['bar', 'ground'], [{ t: 0 }]);
    const bar = rows!['bar']!;
    expect(bar['bar'] ?? null, `the flat bar draws nothing under the tilted camera: ${show(bar)}`).toBeNull();
    const refused = obj(bar['refused'], 'the flat bar\'s refusal');
    expect(str(refused['code'], 'refused.code'), 'the refusal\'s code').toBe('geo.scale_varies');
    expect(str(refused['item'], 'refused.item'), 'the refusal names the bar').toBe('bar');
    expect(Math.abs(num(refused['ratio'], 'refused.ratio') - ratio), `the refusal names a ratio of 3.73: ${show(refused)}`).toBeLessThanOrEqual(0.005);
    const ends = points(rows!['ground']!['ends'], 'ground.ends');
    expect(ends.length, 'the ground bar has two ends').toBe(2);
    expect(Math.abs(spanOf(ends) - across), `the 200 m ground bar draws ${spanOf(ends)} px across, want ${across}`).toBeLessThanOrEqual(0.5);
  }, TIMEOUT);
});
