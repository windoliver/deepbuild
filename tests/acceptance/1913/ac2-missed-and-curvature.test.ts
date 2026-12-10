import { describe, expect, it } from 'vitest';
import {
  AC, SIZE, bakeAsset, brief, coveredTexels, crests, decodePng, failure, keptNothing, proof, readAt, recast, seededAround, spheres, stored, troughs, withWorld,
} from './helpers.ts';

const numbersIn = (text: string): number[] => (text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, '')));

describe(`${AC[2]} The texels a cage too thin misses are reported with the cage that fixes them, and the curvature map reads crests and troughs`, () => {
  it(`${AC[2]} at cage 0.001 m the bake fails bake.texels, its reason naming missed above 1% of covered texels, the charts they lie in and the cage that fixes it, storing nothing`, async () => {
    await withWorld(async (w) => {
      const s = spheres(w);
      const expected = recast(s.low, s.high, coveredTexels(s.low, SIZE), 0.001);
      const fix = Math.ceil(expected.largestGap / 1e-5) * 1e-5;
      const ran = await bakeAsset(w, s, 0.001);
      const { check, reason } = failure(ran);
      proof('ac2-cage-0.001.json', { expected: { ...expected, fix }, reply: ran.outcome.value });
      expect(expected.percent, 'missed share the recast finds').toBeGreaterThan(1);
      expect(check).toBe('bake.texels');
      expect(reason).toMatch(/\bmissed\b/);
      expect(numbersIn(reason).some((n) => Number.isInteger(n) && Math.abs(n - expected.missed) <= Math.max(3, expected.missed * 0.001)), `the missed count ${expected.missed} in: ${reason}`).toBe(true);
      const percents = [...reason.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
      expect(percents.some((p) => Math.abs(p - expected.percent) <= 0.06), `${expected.percent.toFixed(3)}% of covered texels in: ${reason}`).toBe(true);
      const charts = /charts\s*:?\s*((?:\d+(?:\s*,\s*|\s+and\s+|\s+))*\d+)/.exec(reason);
      expect(charts, `charts followed by their numbers in: ${reason}`).not.toBeNull();
      expect(charts![1]!.match(/\d+/g)!.map(Number)).toEqual(expected.charts);
      const cage = /a cage of (\d+(?:\.\d+)?(?:e-?\d+)?) m fixes it/.exec(reason);
      expect(cage, `a cage of <X> m fixes it in: ${reason}`).not.toBeNull();
      expect(Math.abs(Number(cage![1]) - fix), `the cage named against ${fix.toFixed(5)} m`).toBeLessThan(5e-10);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_800_000);

  it(`${AC[2]} at cage 0.01 m the stored receipt's missed is 0 and the curvature map reads above 0.5 at 95% of seeded crest points and below at 95% of seeded trough points`, async () => {
    await withWorld(async (w) => {
      const s = spheres(w);
      const ran = await bakeAsset(w, s, 0.01);
      expect(ran.status, brief(ran)).toBe('done');
      const receipt = JSON.parse((await stored(w, ran, 'receipt')).toString('utf8'));
      const map = decodePng(await stored(w, ran, 'curvature'));
      expect([map.width, map.height]).toEqual([SIZE, SIZE]);
      const onCrests = readAt(map.rgba, SIZE, s.low, seededAround(crests(), 1913, 100, 5));
      const onTroughs = readAt(map.rgba, SIZE, s.low, seededAround(troughs(), 1914, 100, 5));
      const above = onCrests.filter((r) => r.rgba[3] === 255 && r.rgba[0] / 255 > 0.5);
      const below = onTroughs.filter((r) => r.rgba[3] === 255 && r.rgba[0] / 255 < 0.5);
      proof('ac2-cage-0.01.json', { outputs: ran.outputs, receipt, crests: onCrests.map((r) => [r.texel, r.rgba]), troughs: onTroughs.map((r) => [r.texel, r.rgba]), above: above.length, below: below.length });
      expect({ from: receipt.from, missed: receipt.missed }).toEqual({ from: 'asset', missed: 0 });
      expect(above.length, 'seeded crest points above 0.5').toBeGreaterThanOrEqual(95);
      expect(below.length, 'seeded trough points below 0.5').toBeGreaterThanOrEqual(95);
    });
  }, 1_800_000);
});
