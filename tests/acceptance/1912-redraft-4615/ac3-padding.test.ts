import { describe, expect, it } from 'vitest';
import { chestGlb, facesOf, readGlb, tintedChest } from './chest.ts';
import { atlasOf, chartTexels, decodePng, mips, paddingAgainstNearestChartTexel, seamsAgainstNonSeamEdges } from './seams.ts';
import { BAKE_TOOL, UNWRAP_TOOL, brief, failure, keptNothing, plantBake, proof, runJob, stored, withWorld, writeInput, type JobRun, type World } from './world.ts';

const AC3 = 'AC3 #1912.a3450a66';
const CRITERION = 'Every texel of a baked map within `padding` px outside a chart equals the chart\'s nearest texel, so the base colour on the two sides of each UV seam of the treasure chest, sampled with bilinear filtering at mips 0 to 3 at seeded points along the seam, differs by no more than the change across a non-seam edge of the same chart; a planted bake with padding 0 bleeds the background across its seams and fails, naming the map and the edge';
const SIZE = 1024;
const PADDING = 16;
const UNWRAP_PARAMS = { uv: 'uv1', texel_density: 64, padding: 32, resolution: SIZE };
const BAKE_PARAMS = { from: 'document', uv: 'uv1', mode: 'atlas', maps: ['base_color'], size: SIZE, padding: PADDING };
const SEAM_POINTS = 6;
const SEED = 4615;

async function unwrapChestGlb(w: World): Promise<JobRun> {
  const ran = await runJob(w, 'unwrap', UNWRAP_TOOL, UNWRAP_PARAMS, [{ name: 'mesh', path: writeInput(w, 'treasure-chest.glb', chestGlb()) }]);
  if (ran.status !== 'done') throw Error(`the treasure chest as a .glb didn't come out of ${UNWRAP_TOOL} done: ${brief(ran)}`);
  return ran;
}
const bakeChest = (w: World, unwrapped: JobRun, tool = BAKE_TOOL): Promise<JobRun> =>
  runJob(w, 'bake', tool, BAKE_PARAMS, [{ name: 'document', path: writeInput(w, 'chest-tint.json', JSON.stringify(tintedChest())) }, { name: 'mesh', sha256: unwrapped.outputs['mesh'] ?? '' }]);

describe(`${AC3} ${CRITERION}`, () => {
  it(`${AC3} the chest's stored .glb unwrap baked with padding ${PADDING}: every texel within ${PADDING} px outside a chart equals its nearest chart texel, each UV seam at mips 0 to 3 differs no more than a non-seam edge of the same chart, and a rerun is a cache hit on the same hashes`, async () => {
    await withWorld(async (w) => {
      const unwrapped = await unwrapChestGlb(w);
      const faces = facesOf(readGlb(await stored(w, unwrapped, 'mesh')));
      const baked = await bakeChest(w, unwrapped);
      expect(baked.status, brief(baked)).toBe('done');
      const map = decodePng(await stored(w, baked, 'base_color'));
      expect([map.width, map.height], `base_color is ${SIZE} × ${SIZE}`).toEqual([SIZE, SIZE]);

      const atlas = atlasOf(faces);
      const padding = paddingAgainstNearestChartTexel(map, chartTexels(faces, SIZE), PADDING);
      const seams = seamsAgainstNonSeamEdges(mips(map, 4), atlas, SEAM_POINTS, SEED);
      const unwrapAgain = await unwrapChestGlb(w);
      const bakedAgain = await bakeChest(w, unwrapAgain);
      proof('ac3-padding.json', {
        unwrap: { outputs: unwrapped.outputs, cache: unwrapped.receipt['cache'] },
        bake: { outputs: baked.outputs, cache: baked.receipt['cache'] },
        rerun: { unwrap: { outputs: unwrapAgain.outputs, cache: unwrapAgain.receipt['cache'] }, bake: { outputs: bakedAgain.outputs, cache: bakedAgain.receipt['cache'] } },
        faces: faces.length, seams: atlas.seams.length,
        texels: { chart: padding.chart, padded: padding.padded, transparentChart: padding.transparentChart.slice(0, 20), wrong: padding.wrong.slice(0, 40) },
        seamRows: seams.rows, seamsWrong: seams.wrong.slice(0, 40), unmeasured: seams.unmeasured,
      });

      expect(faces.length, 'the stored mesh holds the chest\'s 24 faces').toBe(24);
      expect(atlas.seams.length, 'UV seams found on the chest').toBeGreaterThan(0);
      expect(padding.chart, 'chart texels in the atlas').toBeGreaterThan(0);
      expect(padding.transparentChart, 'chart texels the bake left transparent').toEqual([]);
      expect(padding.wrong, `texels within ${PADDING} px outside a chart that differ from their nearest chart texel`).toEqual([]);
      expect(seams.unmeasured, 'seams with no non-seam edge to compare against').toEqual([]);
      expect(seams.wrong, 'seams whose two sides differ more than a non-seam edge of the same chart').toEqual([]);
      expect([unwrapAgain.receipt['cache'], bakedAgain.receipt['cache']], `${brief(unwrapAgain)}\n${brief(bakedAgain)}`).toEqual(['hit', 'hit']);
      expect(unwrapAgain.outputs).toEqual(unwrapped.outputs);
      expect(bakedAgain.outputs).toEqual(baked.outputs);
    });
  }, 1_800_000);

  it(`${AC3} the planted no-padding bake of the chest's stored .glb unwrap bleeds the background across its seams and fails bake.padding naming base_color and the edge, storing nothing`, async () => {
    await withWorld(async (w) => {
      const unwrapped = await unwrapChestGlb(w);
      const tool = await plantBake(w, 'no-padding');
      const ran = await bakeChest(w, unwrapped, tool);
      const { check, reason } = failure(ran);
      proof('ac3-planted-no-padding.json', { mesh: unwrapped.outputs['mesh'], reply: ran.outcome.value });
      expect(check).toBe('bake.padding');
      expect(reason).toContain('base_color');
      expect(reason).toMatch(/\bedge\b/);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_800_000);
});
