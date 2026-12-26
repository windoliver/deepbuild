import { describe, it } from 'vitest';
import { HD, MAPPING, TO_THE_CORNER, drawing, smallBall, type Through } from './fixtures.ts';
import { AC, failsNaming, linearPlane, none, requireMetal, runGpu, useBin, useDir } from './helpers.ts';
import { axesOf, glowsIn, lightAround, type Axes } from './lens.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
function ballAxes(through: Through, planted?: 'lens_maps_equidistant'): Axes {
  requireMetal();
  const out = dir();
  const [reply] = runGpu(gpu(), out, [drawing(out, smallBall(through))], planted);
  const plane = linearPlane(out, reply!, HD, 'the small ball');
  const [largest] = glowsIn(plane).sort((a, b) => b.pixels - a.pixels);
  if (!largest) throw Error('the frame shows no ball');
  return axesOf(lightAround(plane, largest.centre, 60), TO_THE_CORNER);
}
const notADisk = (axes: Axes): string[] => (axes.ratio <= 1.02 ? [] : [`small_ball draws ${axes.long.toFixed(1)} by ${axes.short.toFixed(1)}, its axes ${((axes.ratio - 1) * 100).toFixed(1)}% apart`]);
const apart = (axes: Axes, percent: number, what: string): string[] =>
  (Math.abs((axes.ratio - 1) * 100 - percent) <= 1.5 ? [] : [`${what} draws the axes ${((axes.ratio - 1) * 100).toFixed(1)}% apart, not ${percent}%`]);

describe(`${AC[2]} a 2 cm ball 50° off the axis`, () => {
  it(`${AC[2]} the stereographic lens draws the ball as a disk whose long and short axes agree within 2%, and the flat view's are 56% apart`, () => {
    none(notADisk(ballAxes({ mapping: MAPPING })), 'the ball through the stereographic lens');
    const flat = ballAxes({});
    failsNaming(notADisk(flat), 'small_ball', 'the flat view');
    none(apart(flat, 56, 'the flat view'), 'the ball through the flat view');
  });

  it(`${AC[2]} an equidistant lens, and a planted resample that maps equidistant when asked for stereographic, draw the axes 14% apart and fail`, () => {
    for (const [what, axes] of [['the equidistant lens', ballAxes({ mapping: 'equidistant' })], ['the planted resample', ballAxes({ mapping: MAPPING }, 'lens_maps_equidistant')]] as const) {
      failsNaming(notADisk(axes), 'small_ball', what);
      none(apart(axes, 14, what), what);
    }
  });
});
