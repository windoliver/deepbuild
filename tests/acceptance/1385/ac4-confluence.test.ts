import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, fork, hydro, params, show } from './helpers.ts';

describe(`${AC[4]} a river widens by the width law below a confluence`, () => {
  it(`${AC[4]} where the fork's two valleys of equal drainage area meet, the river below is √2 times as wide as either above, within 5%`, async () => {
    const h = await hydro(params(0.001), fork());
    const tributary = h.curves.find((c) => c.to !== null && h.curves.some((t) => t.id === c.to));
    expect(tributary, `one curve flows into another: ${show(h.curves.map((c) => ({ id: c.id, to: c.to })))}`).toBeDefined();
    const trunk = h.curves.find((c) => c.id === tributary!.to)!;
    const k = trunk.points.findIndex((p, i) => i > 0 && p.area >= 1.8 * trunk.points[i - 1]!.area);
    expect(k, `the trunk's drainage area about doubles at one point: ${show(trunk.points.map((p) => p.area))}`).toBeGreaterThan(0);
    const [above, below, side] = [trunk.points[k - 1]!, trunk.points[k]!, tributary!.points[tributary!.points.length - 1]!];
    const ratio = below.width / above.width;
    expect(Math.abs(ratio / Math.SQRT2 - 1), `the width below ${below.width} m over the width above ${above.width} m is ${ratio.toFixed(4)}, √2 within 5%`).toBeLessThanOrEqual(0.05);
    expect(Math.abs(below.width / side.width / Math.SQRT2 - 1), `the width below over the tributary's ${side.width} m is √2 within 5%`).toBeLessThanOrEqual(0.05);
  }, TIMEOUT);
});
