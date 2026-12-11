import { describe, expect, it } from 'vitest';
import { CRATE_SIDE, INNER_TRIANGLES, LOW_FILL, SMALL_CRATE_TRIANGLES, crateWithSealedBox, lowFillCrate, threeMaterialCrate } from './gltf.ts';
import { AC, TIMEOUT, TOOLS, asInput, brief, chainHas, fileOf, findingOf, namesNear, passed, proof, reading, runGame, withWorld, type Recipe } from './helpers.ts';

const CRATE: Recipe = { class: 'prop', prompt: 'a wooden crate', height: CRATE_SIDE, budget: 'small_prop' };
const innerFace = (text: string): boolean => [...text.matchAll(/\b\d+:(\d+)\b/g)].some((m) => Number(m[1]) >= SMALL_CRATE_TRIANGLES && Number(m[1]) < SMALL_CRATE_TRIANGLES + INNER_TRIANGLES);

describe(`${AC[4]} materials, uv1 fill and hidden faces are judged against the class: 3 materials fail until an atlas bake, a 0.35 uv1 fill fails naming the unwrap job, and a sealed interior box fails naming its faces`, () => {
  it(`${AC[4]} the 3-material crate fails materials_max: 1 naming the count and an atlas bake; with bake: atlas it passes with one material, the atlas job on game-atlas@1.0.0 in LOD 0's chain`, async () => {
    await withWorld(async (w) => {
      const mesh = fileOf(w, 'mesh', threeMaterialCrate());
      const three = await runGame(w, CRATE, [asInput(mesh)]);
      const baked = await runGame(w, { ...CRATE, bake: 'atlas' }, [asInput(mesh)]);
      proof('ac4-materials.json', { three: three.value, baked: baked.value });
      const finding = findingOf(three, 'materials_max');
      expect(namesNear(finding, 3, 0), `the finding names the count, 3: ${finding}`).toBe(true);
      expect(finding, 'the finding names an atlas bake as the fix').toMatch(/atlas/);
      passed(baked);
      expect(reading(baked, 'materials')).toBe(1);
      chainHas(baked, 'atlas', TOOLS.atlas, /^lod0(\/|$)/);
    });
  }, TIMEOUT);

  it(`${AC[4]} a crate whose uv1 fill is 0.35, given as lod0, fails uv_fill_min naming the fill and the unwrap job it stands in for; a sealed interior box of 400 triangles fails hidden_max naming its faces and their share`, async () => {
    await withWorld(async (w) => {
      const low = fileOf(w, 'lod0', lowFillCrate());
      const filled = await runGame(w, CRATE, [asInput(low, 'mesh'), asInput(low, 'lod0')]);
      const sealed = fileOf(w, 'lod0', crateWithSealedBox());
      const hidden = await runGame(w, CRATE, [asInput(sealed, 'mesh'), asInput(sealed, 'lod0')]);
      proof('ac4-uv-hidden.json', { filled: filled.value, hidden: hidden.value });
      const fill = findingOf(filled, 'uv_fill_min');
      expect(namesNear(fill, LOW_FILL, 0.02), `the finding names the fill, 0.35: ${fill}`).toBe(true);
      expect(fill, 'the finding names the unwrap job').toMatch(/unwrap/);
      expect(fill, 'the finding names the lod0 input that stood in for it').toMatch(/\blod0\b/);
      const faces = findingOf(hidden, 'hidden_max');
      expect(innerFace(faces), `the finding names the interior box's faces, triangles ${SMALL_CRATE_TRIANGLES}–${SMALL_CRATE_TRIANGLES + INNER_TRIANGLES - 1}: ${brief(hidden)}`).toBe(true);
      expect(namesNear(faces, INNER_TRIANGLES / (SMALL_CRATE_TRIANGLES + INNER_TRIANGLES), 0.01), `the finding names their share of triangles: ${faces}`).toBe(true);
    });
  }, TIMEOUT);
});
