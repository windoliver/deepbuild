import { describe, expect, it } from 'vitest';
import { BAR_AT, equatorDoc, north60Doc } from './fixtures.ts';
import { AC, TIMEOUT, barOf, markOn2d, none, plantedFails, spanOf, useRender, type Bar } from './helpers.ts';

const render = useRender();
const WANT_RATIO = 2;
const WITHIN = 0.005;

function bars(planted?: string): { equator: Bar; north60: Bar } {
  return { equator: barOf(markOn2d(render(), equatorDoc(), 'bar-equator', planted), 'bar-equator'), north60: barOf(markOn2d(render(), north60Doc(), 'bar-60n', planted), 'bar-60n') };
}
function failures({ equator, north60 }: { equator: Bar; north60: Bar }): string[] {
  const out: string[] = [];
  for (const [id, bar] of [['bar-equator', equator], ['bar-60n', north60]] as const) {
    if (Math.abs(bar.km - 100) > 1e-9) out.push(`${id} is ${bar.km} km, not the 100 km bar`);
    if (bar.ends.some(([, y]) => Math.abs(y - BAR_AT[1]) > 1e-3)) out.push(`${id}'s ends ${JSON.stringify(bar.ends)} leave the frame's line through its anchor at y = ${BAR_AT[1]}`);
    if (Math.abs(spanOf(bar.ends) - bar.px) > 1e-3) out.push(`${id} says ${bar.px} px but its ends are ${spanOf(bar.ends)} apart`);
  }
  const ratio = spanOf(north60.ends) / spanOf(equator.ends);
  if (Math.abs(ratio / WANT_RATIO - 1) > WITHIN) out.push(`bar-60n draws ${ratio.toFixed(5)} × as long as bar-equator, not ${WANT_RATIO.toFixed(3)} × within 0.5%`);
  return out;
}

describe(`${AC[1]} on Mercator a 100 km bar at 60°N draws twice as long as one on the equator`, () => {
  it(`${AC[1]} Mercator centered on (0, 0): the 100 km bar anchored at 60°N draws 2.000 × as long in px as the one on the equator, within 0.5%`, () => {
    const drawn = bars();
    none(failures(drawn), 'the two 100 km bars');
    expect(spanOf(drawn.equator.ends), 'the equator bar is 100 km at 1.5 u a km').toBeCloseTo(150, 1);
  }, TIMEOUT);

  it(`${AC[1]} the planted bar sized from the map's bounds fails, naming bar-60n`, () => {
    plantedFails(failures(bars('bar_from_bounds')), 'bar-60n', 'bar_from_bounds');
  }, TIMEOUT);
});
