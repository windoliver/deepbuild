import { describe, expect, it } from 'vitest';
import {
  AC, SIZE, bakeAsset, brief, coveredTexels, decodePng, failure, keptNothing, normalAgainstAnalytic, plant, proof, spheres, stored, withWorld, DISTANCE,
} from './helpers.ts';

const CAGE = 0.01;

describe(`${AC[1]} A bake from the bumped 20,000-triangle sphere onto the 960-triangle sphere stores the bump in the low's tangent frame`, () => {
  it(`${AC[1]} the right bake's normal map decodes within 3° of the analytic bump normal on 99% of covered texels, and a rerun is a cache hit on the same hashes`, async () => {
    await withWorld(async (w) => {
      const s = spheres(w);
      const ran = await bakeAsset(w, s, CAGE);
      expect(ran.status, brief(ran)).toBe('done');
      const map = decodePng(await stored(w, ran, 'normal'));
      expect([map.width, map.height]).toEqual([SIZE, SIZE]);
      const reading = normalAgainstAnalytic(map.rgba, s.low, coveredTexels(s.low, SIZE), CAGE, DISTANCE, 3);
      const again = await bakeAsset(w, s, CAGE);
      proof('ac1-normal.json', {
        source: s.sha, outputs: ran.outputs, receipt: JSON.parse((await stored(w, ran, 'receipt')).toString('utf8')), rerun: { outputs: again.outputs, receipt: again.receipt },
        covered: reading.covered, unhit: reading.unhit, within_3: reading.within, share: reading.within / reading.covered, tilted_2: reading.tilted, shows_bump: reading.showsBump, worst: reading.worst,
      });
      expect(reading.unhit, 'covered texels the bake left without a hit').toBe(0);
      expect(reading.within / reading.covered, `share of covered texels within 3° of the analytic normal; ${reading.worst.join('; ')}`).toBeGreaterThanOrEqual(0.99);
      expect(reading.tilted, 'texels whose analytic normal tilts 2° or more from the low\'s').toBeGreaterThan(0);
      expect(reading.showsBump / reading.tilted, 'share of those whose decoded normal lies within half that tilt of the analytic normal').toBeGreaterThanOrEqual(0.99);
      expect({ status: again.status, cache: again.receipt.cache, outputs: again.outputs }, brief(again)).toEqual({ status: 'done', cache: 'hit', outputs: ran.outputs });
    });
  }, 1_800_000);

  it(`${AC[1]} the planted green-down bake fails bake.texels by more than 3°, named as a convention error, storing nothing`, async () => {
    await withWorld(async (w) => {
      const s = spheres(w);
      const tool = await plant(w, 'green-down');
      const ran = await bakeAsset(w, s, CAGE, tool);
      const { check, reason } = failure(ran);
      proof('ac1-planted-green-down.json', { reply: ran.outcome.value });
      expect(check).toBe('bake.texels');
      expect(reason).toContain('normal_convention');
      expect(reason).toContain('convention error');
      const angles = [...reason.matchAll(/(\d+(?:\.\d+)?)\s*(?:°|degrees?\b)/g)].map((m) => Number(m[1]));
      expect(angles.some((a) => a > 3), `an angle past 3° named in: ${reason}`).toBe(true);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_800_000);
});
