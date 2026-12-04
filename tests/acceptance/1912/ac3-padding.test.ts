import { describe, expect, it } from 'vitest';
import {
  AC, bake, brief, chartTexels, chest, decodePng, failure, keptNothing, mips, paddingAgainstNearest, plant, proof, seamsAgainstInterior, seededTs,
  stored, tintedChest, unwrapChest, withWorld,
} from './helpers.ts';

const SIZE = 1024;
const PADDING = 16;
const UNWRAP = { texel_density: 64, resolution: SIZE, padding: 2 * PADDING };

const PARAMS = { mode: 'atlas' as const, maps: ['base_color'], size: SIZE, padding: PADDING };

describe(`${AC[3]} A bake's padding holds across the treasure chest's UV seams at mips 0 to 3`, () => {
  it(`${AC[3]} every texel within padding outside a chart equals its nearest chart texel, the base colour across each seam at mips 0 to 3 differs no more than across a non-seam edge, and a rerun is a cache hit on the same hashes`, async () => {
    await withWorld(async (w) => {
      const unwrapped = await unwrapChest(w, chest(), UNWRAP);
      const doc = tintedChest();
      const ran = await bake(w, doc, PARAMS, unwrapped.path);
      expect(ran.status, brief(ran)).toBe('done');
      const map = decodePng(await stored(w, ran, 'base_color'));
      const receipt = JSON.parse((await stored(w, ran, 'receipt')).toString('utf8'));
      expect([map.width, map.height]).toEqual([SIZE, SIZE]);
      const owner = chartTexels(unwrapped.mesh, SIZE);
      const padding = paddingAgainstNearest(map, owner, PADDING);
      const seams = seamsAgainstInterior(unwrapped.mesh, mips(map, 4), seededTs(1912, 6));
      const again = await bake(w, doc, PARAMS, unwrapped.path);
      proof('ac3-chest.json', {
        unwrap: unwrapped.run.outputs, outputs: ran.outputs, receipt, reply_receipt: ran.receipt, rerun: { outputs: again.outputs, receipt: again.receipt },
        texels: { chart: padding.chart, padded: padding.padded, background: padding.background }, wrong: padding.wrong, seams: seams.seams, inner: seams.inner,
        over: seams.findings.slice(0, 40), worst: seams.worst,
      });
      expect(padding.padded, 'texels within padding of a chart').toBeGreaterThan(0);
      expect(padding.wrong, 'texels that aren\'t their nearest chart texel within padding, or aren\'t background past it').toEqual([]);
      expect({ evaluated: receipt.evaluated, padded: receipt.padded }, 'the stored receipt counts the chart texels and the padded ones').toEqual({ evaluated: padding.chart, padded: padding.padded });
      expect(seams.seams, 'the chest\'s UV seams').toBeGreaterThan(0);
      expect(seams.inner, 'the chest\'s non-seam edges').toBeGreaterThan(0);
      expect(seams.findings, 'seam points whose two sides differ past the change across a non-seam edge of their charts').toEqual([]);
      expect({ status: again.status, cache: again.receipt.cache, outputs: again.outputs }, brief(again)).toEqual({ status: 'done', cache: 'hit', outputs: ran.outputs });
    });
  }, 1_800_000);

  it(`${AC[3]} the planted no-padding bake bleeds the background across the seams and fails bake.padding naming the map and the edge, storing nothing`, async () => {
    await withWorld(async (w) => {
      const unwrapped = await unwrapChest(w, chest(), UNWRAP);
      const tool = await plant(w, 'no-padding');
      const ran = await bake(w, tintedChest(), PARAMS, unwrapped.path, tool);
      const { check, reason } = failure(ran);
      proof('ac3-planted-no-padding.json', { reply: ran.outcome.value });
      expect(check).toBe('bake.padding');
      expect(reason).toContain('base_color');
      expect(reason).toMatch(/\bedge\b/);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_800_000);
});
