import { describe, expect, it } from 'vitest';
import { CRATE_SIDE, CRATE_TRIANGLES, generatedCrate, readGlb, topNodes, trianglesUnder, type Glb } from './gltf.ts';
import { AC, TIMEOUT, TOOLS, asInput, brief, chainHas, fileOf, findingOf, namesNear, passed, proof, reading, runGame, setOf, show, stored, withWorld, type Recipe } from './helpers.ts';

const BUDGET = [2000, 800, 200];
const CRATE: Recipe = { class: 'prop', prompt: 'a wooden crate', height: CRATE_SIDE, budget: 'small_prop' };

function lodTriangles(g: Glb): number[] {
  const tops = topNodes(g);
  const lods = [1, 2].map((i) => tops.find((n) => String(g.json.nodes[n].name ?? '').endsWith(`_LOD${i}`)));
  expect(lods.every((n) => n !== undefined), `the asset holds top-level nodes named _LOD1 and _LOD2: ${show(tops.map((n) => g.json.nodes[n].name))}`).toBe(true);
  return [trianglesUnder(g, 0), ...lods.map((n) => trianglesUnder(g, n!))];
}

describe(`${AC[1]} a small_prop crate from a 48,000-triangle stand-in mesh comes out within every budget with rising LOD errors and physics.agree passing, and a recipe that skips the remesh fails naming the LOD and the budget`, () => {
  it(`${AC[1]} the crate's set is done within 2,000/800/200 triangles over three LODs and a 1,024 px texture, its LOD errors rise strictly, physics.agree passes on 20,480 rays, and the chain names the remesh, unwrap and simplify by hash`, async () => {
    await withWorld(async (w) => {
      const mesh = fileOf(w, 'mesh', generatedCrate());
      const g = await runGame(w, CRATE, [asInput(mesh)]);
      proof('ac1-crate.json', g.value);
      passed(g);
      const set = setOf(w, g);
      expect({ lods: set.budget?.lods, triangles: set.budget?.triangles, texture: set.budget?.texture }).toEqual({ lods: 3, triangles: BUDGET, texture: 1024 });
      const triangles = [0, 1, 2].map((i) => reading(g, `lod${i}_triangles`));
      const errors = [0, 1, 2].map((i) => reading(g, `lod${i}_error`));
      expect(reading(g, 'lods')).toBe(3);
      triangles.forEach((t, i) => expect(t, `LOD ${i} triangles`).toBeLessThanOrEqual(BUDGET[i]!));
      expect(reading(g, 'texture_px')).toBeLessThanOrEqual(1024);
      expect(errors[1]! > errors[0]! && errors[2]! > errors[1]!, `LOD errors ${show(errors)} rise strictly`).toBe(true);
      expect(reading(g, 'agree_rays'), 'physics.agree casts a 64 grid down and four slanted ones').toBe(20_480);
      expect((set.lods as { triangles: number }[]).map((l) => l.triangles)).toEqual(triangles);
      const asset = readGlb(stored(w, g.outputs.asset ?? ''));
      expect(lodTriangles(asset), 'the triangles under node 0 and each _LOD<i> node of the delivered asset').toEqual(triangles);
      expect(triangles[0], 'the stand-in mesh was remeshed').toBeLessThan(CRATE_TRIANGLES);
      chainHas(g, 'remesh', TOOLS.remesh, /^lod0(\/|$)/);
      chainHas(g, 'unwrap', TOOLS.unwrap, /^lod0(\/|$)/);
      chainHas(g, 'simplify', TOOLS.simplify, /^lods$/);
    });
  }, TIMEOUT);

  it(`${AC[1]} the planted game-skips-remesh recipe leaves LOD 0 at 48,000 triangles and fails budget.triangles, naming the LOD and the 2,000-triangle budget`, async () => {
    await withWorld(async (w) => {
      const mesh = fileOf(w, 'mesh', generatedCrate());
      const g = await runGame(w, CRATE, [asInput(mesh)]);
      proof('ac1-skips-remesh.json', g.value);
      const finding = findingOf(g, 'budget.triangles');
      expect(reading(g, 'lod0_triangles'), brief(g)).toBe(CRATE_TRIANGLES);
      expect(finding, 'the finding names LOD 0').toMatch(/\blod ?0\b/i);
      expect(namesNear(finding, CRATE_TRIANGLES, 0), `the finding names 48,000 triangles: ${finding}`).toBe(true);
      expect(namesNear(finding, 2000, 0), `the finding names the 2,000-triangle budget: ${finding}`).toBe(true);
    }, 'game-skips-remesh');
  }, TIMEOUT);
});
