import { describe, expect, it } from 'vitest';
import { CHECK, brief, chest, faultsAgainst, failure, keptNothing, measure, planarCharts, plant, proof, unwrap, withWorld } from './helpers.ts';

const PARAMS = { texel_density: 64, resolution: 1024, padding: 4 };

describe('AC1 #1911.16e33ce2 A stub unwrap that overlaps two of the chest\'s charts and flips a triangle fails naming both charts and the triangle, storing nothing; one past the stretch bound fails naming the chart; their twin passes', () => {
  it('the right tool unwraps the chest into its coplanar charts with no overlap, flip, stretch, density or padding fault, and a rerun is a cache hit on the same hashes', async () => {
    await withWorld(async (w) => {
      const input = chest();
      const first = await unwrap(w, input, PARAMS);
      expect(first.status, brief(first)).toBe('done');
      const m = measure(input, first.out!, PARAMS.resolution);
      const want = planarCharts(input);
      expect(want.length).toBeGreaterThanOrEqual(6);
      expect(m.charts.map((c) => c.inputFaces), 'the output\'s charts, read through shared output vertices').toEqual(want);
      expect(faultsAgainst(m, { density: 64, padding: 4 })).toEqual([]);
      const again = await unwrap(w, input, PARAMS);
      proof('ac1-chest.json', { outputs: first.outputs, receipt: first.receipt, rerun: { outputs: again.outputs, receipt: again.receipt, started: again.started }, charts: m.charts.map((c) => ({ chart: c.chart, faces: c.inputFaces, density: c.density })) });
      expect({ status: again.status, cache: again.receipt.cache, outputs: again.outputs }, brief(again)).toEqual({ status: 'done', cache: 'hit', outputs: first.outputs });
    });
  }, 1_200_000);

  it('the planted overlap-and-flip unwrap fails unwrap.charts naming charts 0 and 1 and chart 1\'s flipped first face, and stores nothing', async () => {
    await withWorld(async (w) => {
      const input = chest();
      const tool = await plant(w, 'overlap-and-flip');
      const ran = await unwrap(w, input, PARAMS, tool);
      const { check, reason } = failure(ran);
      const face = planarCharts(input)[1]![0]!;
      proof('ac1-planted-overlap-and-flip.json', { reply: ran.outcome.value });
      expect(check).toBe(CHECK);
      expect(reason).toMatch(/chart 0 \(item mesh\) and chart 1 \(item mesh\) overlap|chart 1 \(item mesh\) and chart 0 \(item mesh\) overlap/);
      expect(reason).toContain(`chart 1 (item mesh): face ${face} is flipped`);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_200_000);

  it('the planted stretched unwrap fails unwrap.charts naming chart 1 past the 0.25 stretch bound, and stores nothing', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'stretched');
      const ran = await unwrap(w, chest(), PARAMS, tool);
      const { check, reason } = failure(ran);
      proof('ac1-planted-stretched.json', { reply: ran.outcome.value });
      expect(check).toBe(CHECK);
      expect(reason).toMatch(/chart 1 \(item mesh\): area stretch at the 99th percentile is \d+\.\d\d, past 0\.25/);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_200_000);
});
