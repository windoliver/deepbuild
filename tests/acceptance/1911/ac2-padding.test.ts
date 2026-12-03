import { describe, expect, it } from 'vitest';
import { CHECK, brief, chest, failure, measure, planarCharts, plant, proof, unwrap, withWorld } from './helpers.ts';

const PARAMS = { texel_density: 64, resolution: 1024, padding: 4 };

describe('AC2 #1911.dfe357f7 A stub unwrap whose charts touch fails the padding rule naming both charts; its 4 px twin passes', () => {
  it('the right tool at padding 4 leaves every pair of the chest\'s charts at least 4 px apart at 1024 px', async () => {
    await withWorld(async (w) => {
      const input = chest();
      const ran = await unwrap(w, input, PARAMS);
      expect(ran.status, brief(ran)).toBe('done');
      const m = measure(input, ran.out!, PARAMS.resolution);
      proof('ac2-padding.json', { outputs: ran.outputs, gaps: m.gaps });
      expect(m.charts.length).toBe(planarCharts(input).length);
      expect(m.overlaps).toEqual([]);
      expect(m.gaps.filter((g) => g.px < 4 - 1e-6)).toEqual([]);
    });
  }, 1_200_000);

  it('the planted charts-touch unwrap fails unwrap.charts on padding, naming two of the chest\'s charts', async () => {
    await withWorld(async (w) => {
      const count = planarCharts(chest()).length;
      const tool = await plant(w, 'charts-touch');
      const ran = await unwrap(w, chest(), PARAMS, tool);
      const { check, reason } = failure(ran);
      proof('ac2-planted-charts-touch.json', { reply: ran.outcome.value });
      expect(check).toBe(CHECK);
      const named = [...reason.matchAll(/chart (\d+) \(item mesh\) and chart (\d+) \(item mesh\) lie (\d+\.\d\d) px apart at 1024 px, under the padding of 4 px/g)];
      expect(named.length, reason).toBeGreaterThan(0);
      for (const [, a, b, px] of named) {
        expect(Number(a)).not.toBe(Number(b));
        expect(Math.max(Number(a), Number(b))).toBeLessThan(count);
        expect(Number(px)).toBeLessThan(4);
      }
    });
  }, 1_200_000);
});
