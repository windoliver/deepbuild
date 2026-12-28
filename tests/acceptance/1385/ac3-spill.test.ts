import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, hydro, params, show, twoBasins } from './helpers.ts';

const UPPER_SPILL = 11.0;
const LOWER_SPILL = 8.6;
const UPPER_SPILL_X = 50;

describe(`${AC[3]} a lake fills to its spill height and its outlet river starts there`, () => {
  it(`${AC[3]} on the two-basin plate the upper lake stands at its spill height 11.0 m within 1 cm, the lower at 8.6 m, and the upper lake's outlet river starts at x = 50 m at the lake's level`, async () => {
    const h = await hydro(params(0.002), twoBasins());
    expect(h.lakes.length, `the job fills both basins: ${show(h.lakes)}`).toBeGreaterThanOrEqual(2);
    const [upper, lower] = [...h.lakes].sort((a, b) => b.level - a.level);
    expect(Math.abs(upper!.level - UPPER_SPILL), `the upper lake's level ${upper!.level} m is its spill height ${UPPER_SPILL} m within 1 cm`).toBeLessThanOrEqual(0.01);
    expect(Math.abs(lower!.level - LOWER_SPILL), `the lower lake's level ${lower!.level} m is its spill height ${LOWER_SPILL} m within 1 cm`).toBeLessThanOrEqual(0.01);
    const outlet = h.curves.find((c) => c.id === upper!.outlet);
    expect(outlet, `the upper lake names its outlet river ${String(upper!.outlet)} among the curves ${h.curves.map((c) => c.id).join(', ')}`).toBeDefined();
    const head = outlet!.points[0]!;
    expect(Math.abs(head.surface - upper!.level), `the outlet river's first surface height ${head.surface} m is the lake's level ${upper!.level} m within 1 cm`).toBeLessThanOrEqual(0.01);
    expect(Math.abs(head.x - UPPER_SPILL_X), `the outlet river starts at the spill, x = ${UPPER_SPILL_X} m within one 2 m cell; it starts at x = ${head.x} m`).toBeLessThanOrEqual(2);
  }, TIMEOUT);
});
