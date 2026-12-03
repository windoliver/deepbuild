import { describe, expect, it } from 'vitest';
import { CHECK, ITEM_IDS, brief, faceOrderFaults, faultsAgainst, failure, measure, placedFour, planarCharts, plant, proof, unwrap, withWorld } from './helpers.ts';

const PARAMS = { texel_density: 64, resolution: 1024, padding: 4 };

describe('AC4 #1911.ac513cce One mesh placed four times, once mirrored and once scaled non-uniformly, gets four sets of charts with none overlapping in uv1; a planted unwrap reusing the shared charts fails naming both items', () => {
  it('the right tool gives each of the four placed copies its own set of charts, none overlapping another', async () => {
    await withWorld(async (w) => {
      const input = placedFour();
      const ran = await unwrap(w, input, PARAMS);
      expect(ran.status, brief(ran)).toBe('done');
      expect(faceOrderFaults(input, ran.out!)).toEqual([]);
      const m = measure(input, ran.out!, PARAMS.resolution);
      const per = planarCharts(input);
      proof('ac4-items.json', { outputs: ran.outputs, charts: m.charts.map((c) => ({ chart: c.chart, item: c.item, faces: c.inputFaces, density: c.density })) });
      expect(ITEM_IDS.map((_, item) => m.charts.filter((c) => c.item === item).map((c) => c.inputFaces))).toEqual(ITEM_IDS.map(() => per));
      expect(faultsAgainst(m, { density: 64, padding: 4 })).toEqual([]);
    });
  }, 1_200_000);

  it('the planted shares-charts unwrap fails unwrap.charts with overlaps naming charts of two different items', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'shares-charts');
      const ran = await unwrap(w, placedFour(), PARAMS, tool);
      const { check, reason } = failure(ran);
      proof('ac4-planted-shares-charts.json', { reply: ran.outcome.value });
      expect(check).toBe(CHECK);
      const pairs = [...reason.matchAll(/chart \d+ \(item ([\w-]+)\) and chart \d+ \(item ([\w-]+)\) overlap/g)].filter(([, a, b]) => a !== b);
      expect(pairs.length, reason).toBeGreaterThan(0);
      expect(pairs.every(([, a, b]) => ITEM_IDS.includes(a!) && ITEM_IDS.includes(b!)), reason).toBe(true);
    });
  }, 1_200_000);
});
