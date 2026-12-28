import { describe, expect, test } from 'vitest';
import {
  AC, CHECK, PLACED, TOOL, failure, itemsOf, keptNothing, measure, overlappingPairs, placedBoxGlb, plant, plantWrites, proof, readGlb, runJob, show,
  unwrapDone, unwrapParams, withWorld, writeInput,
} from './helpers.ts';

const PARAMS = unwrapParams(64, 512);
const FACES = 12;

describe(AC[4], () => {
  test('AC4 #1911.ac513cce the right unwrap of one box placed four times keeps the four nodes and their transforms, gives each its own mesh and charts, and no two charts overlap in uv1', async () => {
    await withWorld(async (w) => {
      const glb = placedBoxGlb();
      const done = await unwrapDone(w, TOOL, PARAMS, writeInput(w, 'placed', glb));
      const u = done.unwrapped;
      const given = itemsOf(readGlb(glb));
      expect(u.items.map((i) => i.id)).toEqual([...PLACED]);
      u.items.forEach((item, i) => item.matrix.forEach((v, k) => expect(Math.abs(v - given[i]!.matrix[k]!), `${item.id}'s world matrix`).toBeLessThanOrEqual(1e-6)));
      expect(new Set(u.items.map((i) => i.mesh)).size).toBe(4);
      expect(u.faces.length).toBe(4 * FACES);
      u.faces.forEach((f, k) => expect([f.itemIndex, f.local], `output face ${k}`).toEqual([Math.floor(k / FACES), k % FACES]));
      const m = measure(u, 64, 512);
      expect(new Set(m.charts.map((c) => c.item))).toEqual(new Set(PLACED));
      const overlaps = overlappingPairs(m.charts);
      expect(overlaps.map((p) => `${p.a.item} ${show(p.a.faces)} over ${p.b.item} ${show(p.b.faces)}`)).toEqual([]);
      proof('ac4-placed.json', { outputs: done.run.outputs, charts: m.charts.map((c) => ({ item: c.item, faces: c.faces })) });
    });
  });

  test('AC4 #1911.ac513cce the planted shares-charts unwrap fails unwrap.charts naming both items whose charts lie over each other, and stores nothing', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'shares-charts');
      const glb = placedBoxGlb();
      const wrote = plantWrites(w, tool, PARAMS, glb);
      const m = measure(wrote.unwrapped, 64, 512);
      const shared = overlappingPairs(m.charts).filter((p) => p.a.item !== p.b.item).map((p) => [p.a.item, p.b.item] as const);
      expect(shared.length, 'the planted output lays no two items\' charts over each other').toBeGreaterThan(0);
      const ran = await runJob(w, tool, PARAMS, writeInput(w, 'placed', glb));
      const { check, reason } = failure(ran);
      expect(check).toBe(CHECK);
      expect(shared.some(([a, b]) => reason.includes(a) && reason.includes(b)), `items sharing charts ${show(shared)}; reason ${reason}`).toBe(true);
      expect(await keptNothing(w, ran)).toEqual([]);
      proof('ac4-shares-charts.json', { reason, shared });
    });
  });
});
