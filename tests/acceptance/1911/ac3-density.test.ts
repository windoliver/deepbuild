import { describe, expect, it } from 'vitest';
import { CHECK, PLANE_SIDES, brief, failure, measure, planes, plant, proof, unwrap, withWorld } from './helpers.ts';

const PARAMS = { texel_density: 64, resolution: 1024, padding: 4 };

describe('AC3 #1911.906be65b Three planes of 1, 2 and 4 m unwrapped together at 64 px/m get texel densities within 1% of each other; a planted unwrap at each chart\'s own scale fails naming the chart and its density', () => {
  it('the right tool gives the three planes three charts whose texel densities agree within 1%', async () => {
    await withWorld(async (w) => {
      const input = planes();
      const ran = await unwrap(w, input, PARAMS);
      expect(ran.status, brief(ran)).toBe('done');
      const densities = measure(input, ran.out!, PARAMS.resolution).charts.map((c) => c.density);
      proof('ac3-density.json', { outputs: ran.outputs, densities });
      expect(densities.length).toBe(3);
      expect(Math.max(...densities) / Math.min(...densities)).toBeLessThanOrEqual(1.01);
    });
  }, 1_200_000);

  it('the planted own-scale unwrap fails unwrap.charts naming charts 1 and 2 with the densities their own scale gives them', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'own-scale');
      const ran = await unwrap(w, planes(), PARAMS, tool);
      const { check, reason } = failure(ran);
      proof('ac3-planted-own-scale.json', { reply: ran.outcome.value });
      expect(check).toBe(CHECK);
      for (const chart of [1, 2]) {
        const found = new RegExp(`chart ${chart} \\(item mesh\\): texel density (\\d+\\.\\d\\d) px/m is more than 10% off 64 px/m`).exec(reason);
        expect(found, reason).not.toBeNull();
        const want = (64 * PLANE_SIDES[0]!) / PLANE_SIDES[chart]!;
        expect(Math.abs(Number(found![1]) - want) / want).toBeLessThan(0.01);
      }
    });
  }, 1_200_000);
});
