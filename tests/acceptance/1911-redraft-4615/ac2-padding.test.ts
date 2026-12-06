import { describe, expect, test } from 'vitest';
import {
  AC, CHECK, TOOL, chartIdOf, chartPairs, chestGlb, failure, keptNothing, measure, namesChart, plant, plantWrites, proof, runJob, show,
  unwrapDone, unwrapParams, withWorld, writeInput,
} from './helpers.ts';

const PARAMS = unwrapParams(64, 512, 4);

describe(AC[2], () => {
  test('AC2 #1911.dfe357f7 the right unwrap of the chest at padding 4 is stored with every two charts at least 4 px apart at 512 px', async () => {
    await withWorld(async (w) => {
      const done = await unwrapDone(w, TOOL, PARAMS, writeInput(w, 'chest', chestGlb()));
      const m = measure(done.unwrapped, 64, 512);
      const closest = Math.min(...chartPairs(m.charts, 512).map((p) => p.px));
      expect(m.charts.length).toBe(12);
      expect(closest).toBeGreaterThanOrEqual(4 - 1e-3);
      proof('ac2-twin.json', { outputs: done.run.outputs, closest_px: closest });
    });
  });

  test('AC2 #1911.dfe357f7 the planted charts-touch unwrap fails unwrap.charts naming both charts closer than 4 px, and stores nothing', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'charts-touch');
      const glb = chestGlb();
      const wrote = plantWrites(w, tool, PARAMS, glb);
      const m = measure(wrote.unwrapped, 64, 512);
      const close = chartPairs(m.charts, 512).filter((p) => p.px < 4);
      expect(close.length, 'the planted output has no two charts closer than 4 px').toBeGreaterThan(0);
      const named = close.map((p) => [chartIdOf(wrote.receipt, wrote.unwrapped, p.a), chartIdOf(wrote.receipt, wrote.unwrapped, p.b), p.px] as const);
      const ran = await runJob(w, tool, PARAMS, writeInput(w, 'chest', glb));
      const { check, reason } = failure(ran);
      expect(check).toBe(CHECK);
      expect(named.some(([a, b]) => a !== b && namesChart(reason, a) && namesChart(reason, b)), `charts closer than 4 px ${show(named)}; reason ${reason}`).toBe(true);
      expect(await keptNothing(w, ran)).toEqual([]);
      proof('ac2-charts-touch.json', { reason, close: named });
    });
  });
});
