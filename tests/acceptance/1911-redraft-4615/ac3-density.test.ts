import { describe, expect, test } from 'vitest';
import {
  AC, CHECK, TOOL, chartIdOf, density, failure, keptNothing, measure, namesChart, numbersIn, plant, plantWrites, planesGlb, proof, runJob, show,
  unwrapDone, unwrapParams, withWorld, writeInput,
} from './helpers.ts';

const PARAMS = unwrapParams(64, 512);

describe(AC[3], () => {
  test('AC3 #1911.906be65b the right unwrap of planes of 1, 2 and 4 m at 64 px/m gives three charts whose densities, read from the stored uv1, agree within 1%', async () => {
    await withWorld(async (w) => {
      const done = await unwrapDone(w, TOOL, PARAMS, writeInput(w, 'planes', planesGlb()));
      const m = measure(done.unwrapped, 64, 512);
      const densities = m.charts.map((c) => density(m, c, 512));
      expect(m.charts.length).toBe(3);
      expect(Math.max(...densities) / Math.min(...densities) - 1, `densities ${show(densities)}`).toBeLessThanOrEqual(0.01);
      proof('ac3-planes.json', { outputs: done.run.outputs, densities });
    });
  });

  test('AC3 #1911.906be65b the planted own-scale unwrap fails unwrap.charts naming a chart off 64 px/m and its density, and stores nothing', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'own-scale');
      const glb = planesGlb();
      const wrote = plantWrites(w, tool, PARAMS, glb);
      const m = measure(wrote.unwrapped, 64, 512);
      const off = m.charts.map((c) => ({ id: chartIdOf(wrote.receipt, wrote.unwrapped, c), density: density(m, c, 512) })).filter((c) => Math.abs(c.density / 64 - 1) > 0.1);
      expect(off.length, 'the planted output has no chart more than 10% off 64 px/m').toBeGreaterThan(0);
      const ran = await runJob(w, tool, PARAMS, writeInput(w, 'planes', glb));
      const { check, reason } = failure(ran);
      expect(check).toBe(CHECK);
      const numbers = numbersIn(reason);
      expect(off.some((c) => namesChart(reason, c.id) && numbers.some((n) => Math.abs(n / c.density - 1) <= 0.01)), `charts off density ${show(off)}; reason ${reason}`).toBe(true);
      expect(await keptNothing(w, ran)).toEqual([]);
      proof('ac3-own-scale.json', { reason, off });
    });
  });
});
