import { describe, expect, test } from 'vitest';
import {
  AC, CHECK, CHEST_FACES, TOOL, brief, chartIdOf, chestGlb, density, failure, keptNothing, measure, namesChart, namesNumber,
  overlappingPairs, percentile99, plant, plantWrites, proof, runJob, show, unwrapDone, unwrapParams, withWorld, writeInput,
} from './helpers.ts';

const PARAMS = unwrapParams(64, 512);

describe(AC[1], () => {
  test('AC1 #1911.16e33ce2 the right unwrap of the chest .glb gives 12 charts with no flipped triangle, no overlap, stretch at the 99th percentile within 0.25 and density within 10%, stored, and a rerun is a cache hit on the same hashes', async () => {
    await withWorld(async (w) => {
      const path = writeInput(w, 'chest', chestGlb());
      const done = await unwrapDone(w, TOOL, PARAMS, path);
      const u = done.unwrapped;
      expect(u.items.map((i) => i.id)).toEqual(['chest']);
      expect(u.faces.length).toBe(CHEST_FACES);
      const m = measure(u, 64, 512);
      const densities = m.charts.map((c) => density(m, c, 512));
      expect(m.charts.length, `charts by face: ${show(m.charts.map((c) => c.faces))}`).toBe(12);
      expect(m.flipped).toEqual([]);
      expect(overlappingPairs(m.charts).map((p) => [p.a.faces, p.b.faces])).toEqual([]);
      expect(percentile99(m.stretch)).toBeLessThanOrEqual(0.25);
      for (const d of densities) expect(Math.abs(d / 64 - 1), `densities ${show(densities)}`).toBeLessThanOrEqual(0.1);
      const rerun = await runJob(w, TOOL, PARAMS, path);
      expect(rerun.status, brief(rerun)).toBe('done');
      expect(rerun.receipt.cache).toBe('hit');
      expect(rerun.outputs).toEqual(done.run.outputs);
      proof('ac1-chest.json', { outputs: done.run.outputs, receipt: done.receipt, rerun: { outputs: rerun.outputs, cache: rerun.receipt.cache }, charts: m.charts.length, densities, stretch_p99: percentile99(m.stretch) });
    });
  });

  test('AC1 #1911.16e33ce2 the planted overlap-and-flip unwrap fails unwrap.charts naming both overlapping charts and the flipped triangle, and stores nothing', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'overlap-and-flip');
      const glb = chestGlb();
      const wrote = plantWrites(w, tool, PARAMS, glb);
      const m = measure(wrote.unwrapped, 64, 512);
      const overlaps = overlappingPairs(m.charts);
      expect(overlaps.length, 'the planted output lays no two charts over each other').toBeGreaterThan(0);
      expect(m.flipped.length, 'the planted output flips no triangle').toBeGreaterThan(0);
      const ran = await runJob(w, tool, PARAMS, writeInput(w, 'chest', glb));
      const { check, reason } = failure(ran);
      expect(check).toBe(CHECK);
      const named = overlaps.map((p) => [chartIdOf(wrote.receipt, wrote.unwrapped, p.a), chartIdOf(wrote.receipt, wrote.unwrapped, p.b)] as const);
      expect(named.some(([a, b]) => a !== b && namesChart(reason, a) && namesChart(reason, b)), `overlapping charts ${show(named)}; reason ${reason}`).toBe(true);
      const triangles = m.flipped.map((k) => wrote.unwrapped.faces[k]!.local);
      expect(triangles.some((t) => namesNumber(reason, t)), `flipped faces ${show(triangles)}; reason ${reason}`).toBe(true);
      expect(await keptNothing(w, ran)).toEqual([]);
      proof('ac1-overlap-and-flip.json', { reason, overlaps: named, flipped: triangles });
    });
  });

  test('AC1 #1911.16e33ce2 the planted stretched unwrap fails unwrap.charts naming the chart whose stretch passes 0.25, and stores nothing', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'stretched');
      const glb = chestGlb();
      const wrote = plantWrites(w, tool, PARAMS, glb);
      const m = measure(wrote.unwrapped, 64, 512);
      expect(percentile99(m.stretch), 'the planted output has no stretch at the 99th percentile past 0.25').toBeGreaterThan(0.25);
      const stretched = m.charts.filter((c) => c.faces.some((k) => m.stretch[k]! > 0.25)).map((c) => chartIdOf(wrote.receipt, wrote.unwrapped, c));
      const ran = await runJob(w, tool, PARAMS, writeInput(w, 'chest', glb));
      const { check, reason } = failure(ran);
      expect(check).toBe(CHECK);
      expect(stretched.some((id) => namesChart(reason, id)), `stretched charts ${show(stretched)}; reason ${reason}`).toBe(true);
      expect(await keptNothing(w, ran)).toEqual([]);
      proof('ac1-stretched.json', { reason, stretched, stretch_p99: percentile99(m.stretch) });
    });
  });
});
