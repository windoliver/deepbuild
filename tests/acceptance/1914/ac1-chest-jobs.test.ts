import { describe, expect, it } from 'vitest';
import {
  AC, CHEST_TRIANGLES, DENSITY, ORM_PARAMS, SIZE, UNWRAP_PARAMS, bakeParams, brief, byHash, decodePng, done, failure, keptNothing, measure, overlappingPairs, plant, proof,
  readTangents, readUnwrapped, rootNames, runJob, show, stored, strangeVertices, trianglesOf, unwrapAndBake, withWorld, type Input, type JobRun, type Line, type World,
} from './helpers.ts';

const LEVELS = { levels: [{ ratio: 1, max_triangles: 1600 }, { ratio: 1, max_triangles: 500 }] };
const TANGENTS = { uv: 'uv1' };

async function rerunHits(w: World, r: JobRun, inputs: Input[], params: Line): Promise<Line> {
  const again = await runJob(w, r.kind, r.tool, params, inputs);
  return { kind: r.kind, status: again.status, cache: again.receipt.cache, same: JSON.stringify(again.outputs) === JSON.stringify(r.outputs) };
}

describe(`${AC[1]} The treasure chest's jobs give uv1 without overlapping charts, a 1,024 px atlas with an ORM map, LODs at 1,600 and 500 triangles that keep uv1, and MikkTSpace tangents, and a rerun is a cache hit`, () => {
  it(`${AC[1]} the chest's unwrap, bake, pack, simplify and tangents are done with those outputs, and each rerun is a cache hit on the same hashes`, async () => {
    await withWorld(async (w) => {
      const chest = await unwrapAndBake(w);
      const meshSha = chest.unwrap.outputs.mesh!;
      const unwrapped = readUnwrapped(await stored(w, chest.unwrap, 'mesh'));
      const m = measure(unwrapped, DENSITY, SIZE);
      expect(unwrapped.faces.length).toBe(CHEST_TRIANGLES);
      expect(m.charts.length).toBeGreaterThan(1);
      expect(m.flipped, 'flipped uv1 triangles').toEqual([]);
      expect(overlappingPairs(m.charts).map((p) => [p.a.faces.slice(0, 3), p.b.faces.slice(0, 3)]), 'overlapping charts').toEqual([]);

      const packInputs = [byHash('roughness', chest.bake.outputs.roughness!), byHash('metallic', chest.bake.outputs.metallic!)];
      const pack = await done(w, 'pack', ORM_PARAMS, packInputs);
      const orm = decodePng(await stored(w, pack, 'orm'));
      const rough = decodePng(await stored(w, chest.bake, 'roughness'));
      const metal = decodePng(await stored(w, chest.bake, 'metallic'));
      expect([orm.width, orm.height, rough.width, metal.width]).toEqual([SIZE, SIZE, SIZE, SIZE]);
      const wrong: string[] = [];
      for (let k = 0; k < SIZE * SIZE && wrong.length < 20; k++) {
        const want = [255, rough.rgba[4 * k]!, metal.rgba[4 * k]!, 255];
        const got = Array.from(orm.rgba.subarray(4 * k, 4 * k + 4));
        if (got.some((g, c) => g !== want[c])) wrong.push(`texel (${k % SIZE}, ${Math.floor(k / SIZE)}) is ${got.join(', ')}, not ${want.join(', ')}`);
      }
      expect(wrong, 'ORM texels that aren\'t (occlusion 1, the roughness map\'s red, the metallic map\'s red, 255)').toEqual([]);
      expect(new Set(Array.from({ length: SIZE * SIZE }, (_, k) => orm.rgba[4 * k + 1])).size, 'distinct roughness codes in the ORM map').toBeGreaterThan(10);

      const simplify = await done(w, 'simplify', LEVELS, [byHash('mesh', meshSha)]);
      const lods = readUnwrapped(await stored(w, simplify, 'lods'));
      const lodReceipt = JSON.parse((await stored(w, simplify, 'receipt')).toString('utf8')) as Line;
      expect(rootNames(lods)).toEqual(['lod1', 'lod2']);
      const triangles = lods.prims.map(trianglesOf);
      expect(triangles[0]!, `lod1 ${triangles[0]}`).toBeLessThanOrEqual(1600);
      expect(triangles[0]!, `lod1 ${triangles[0]}`).toBeGreaterThanOrEqual(1440);
      expect(triangles[1]!, `lod2 ${triangles[1]}`).toBeLessThanOrEqual(500);
      expect(triangles[1]!, `lod2 ${triangles[1]}`).toBeGreaterThanOrEqual(450);
      expect({ in: lodReceipt.triangles_in, levels: (lodReceipt.levels as Line[]).map((l) => l.triangles) }).toEqual({ in: CHEST_TRIANGLES, levels: triangles });
      const strange = lods.prims.flatMap((prims, i) => strangeVertices(prims, unwrapped.prims[0]!, `lod${i + 1}`));
      expect(strange, 'LOD vertices that aren\'t the unwrapped chest\'s, TEXCOORD_1 and every other attribute byte for byte').toEqual([]);

      const tangents = await done(w, 'tangents', TANGENTS, [byHash('mesh', meshSha)]);
      const framed = readUnwrapped(await stored(w, tangents, 'mesh'));
      const reading = readTangents(framed);
      expect(framed.faces.length).toBe(CHEST_TRIANGLES);
      expect(reading.findings, 'tangents that aren\'t unit, orthogonal, ±1 and along each flat chart\'s ∂position/∂u').toEqual([]);
      expect(reading.judged, 'corners whose faces share one tangent frame').toBeGreaterThan(reading.corners / 2);
      expect([...reading.handedness], 'w against each face\'s ∂position/∂v, one handedness for an unmirrored unwrap').toHaveLength(1);

      const reruns = [
        await rerunHits(w, chest.unwrap, [{ name: 'mesh', path: chest.glb }], UNWRAP_PARAMS),
        await rerunHits(w, chest.bake, [{ name: 'document', path: chest.document }, byHash('mesh', meshSha)], bakeParams()),
        await rerunHits(w, pack, packInputs, ORM_PARAMS),
        await rerunHits(w, simplify, [byHash('mesh', meshSha)], LEVELS),
        await rerunHits(w, tangents, [byHash('mesh', meshSha)], TANGENTS),
      ];
      proof('ac1-chest.json', {
        unwrap: chest.unwrap.outputs, bake: chest.bake.outputs, pack: pack.outputs, simplify: simplify.outputs, tangents: tangents.outputs,
        charts: m.charts.length, lods: { triangles, receipt: lodReceipt }, tangent_corners: { all: reading.corners, judged: reading.judged }, reruns,
      });
      for (const r of reruns) expect(r, show(r)).toEqual({ kind: r.kind, status: 'done', cache: 'hit', same: true });
    });
  }, 3_600_000);

  it(`${AC[1]} the planted drops-uv1 simplify, tangent-sign tangents and orm-swapped pack each fail their output check naming what is wrong, and keep nothing`, async () => {
    await withWorld(async (w) => {
      const chest = await unwrapAndBake(w, ['metallic', 'roughness']);
      const mesh = byHash('mesh', chest.unwrap.outputs.mesh!);

      const dropsUv1 = await runJob(w, 'simplify', await plant(w, 'simplify', 'drops-uv1'), LEVELS, [mesh]);
      const simplify = failure(dropsUv1);
      expect(simplify.check, brief(dropsUv1)).toBe('simplify.levels');
      expect(simplify.reason).toMatch(/\b(lod[12]|level [12])\b/);
      expect(simplify.reason).toContain('TEXCOORD_1');
      expect(await keptNothing(w, dropsUv1)).toEqual([]);

      const sign = await runJob(w, 'tangents', await plant(w, 'tangents', 'tangent-sign'), TANGENTS, [mesh]);
      expect(failure(sign).check, brief(sign)).toBe('tangents.frame');
      expect(await keptNothing(w, sign)).toEqual([]);

      const swapped = await runJob(w, 'pack', await plant(w, 'pack', 'orm-swapped'), ORM_PARAMS, [byHash('roughness', chest.bake.outputs.roughness!), byHash('metallic', chest.bake.outputs.metallic!)]);
      const pack = failure(swapped);
      expect(pack.check, brief(swapped)).toBe('pack.channels');
      expect(pack.reason).toContain('orm');
      expect(await keptNothing(w, swapped)).toEqual([]);
      proof('ac1-plants.json', { 'drops-uv1': dropsUv1.outcome.value, 'tangent-sign': sign.outcome.value, 'orm-swapped': swapped.outcome.value });
    });
  }, 3_600_000);
});
