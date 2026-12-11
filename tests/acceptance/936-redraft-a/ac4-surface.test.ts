import { describe, expect, it } from 'vitest';
import { INTERIOR_TRIANGLES, LOW_FILL, lowFillCrate, sealedBoxCrate, threeMaterialCrate } from './fixtures.ts';
import { AC, TIMEOUT, TOOLS, brief, finding, input, namesNear, numbersIn, reading, runGame, show, withWorld, type Json, type Recipe } from './helpers.ts';

const CRATE: Recipe = { class: 'prop', prompt: 'a wooden shipping crate with plank sides', height: 1.04, budget: 'small_prop' };
const SMALL_CRATE: Recipe = { ...CRATE, height: 0.83 };

describe(`${AC[4]} the small_prop class's materials, uv1 fill and hidden faces: 3 materials fail materials_max until an atlas bake, a 0.35 uv1 fill fails uv_fill_min, and a sealed interior box fails hidden_max`, () => {
  it(`${AC[4]} the crate with 3 materials fails materials_max: 1, naming the count and an atlas bake as the fix, and with bake: "atlas" the atlas job runs and the crate passes with one material`, async () => {
    const crate = threeMaterialCrate();
    await withWorld(async (w) => {
      const plain = await runGame(w, CRATE, [input(w, 'mesh', crate.mesh)]);
      expect({ status: plain.status, check: plain.value.check }, brief(plain)).toEqual({ status: 'failed', check: 'asset.game' });
      const f = finding(plain.reason, 'materials_max');
      expect(f, `the reason has a materials_max finding: ${plain.reason}`).not.toBe('');
      expect(namesNear(f, 3, 0), `it names the count 3: ${f}`).toBe(true);
      expect(/atlas/i.test(f) && /bake/i.test(f), `it names an atlas bake as the fix: ${f}`).toBe(true);

      const baked = await runGame(w, { ...CRATE, bake: 'atlas' }, [input(w, 'mesh', crate.mesh)]);
      expect(baked.status, brief(baked)).toBe('done');
      expect(reading(baked.receipt, 'materials'), show(baked.receipt)).toBe(1);
      const chain = (baked.receipt.chain ?? []) as Json[];
      expect(chain.some((c) => c.kind === 'atlas' && c.tool === TOOLS.atlas && String(c.input).split('/')[0] === 'lod0'), `the atlas job in lod0's chain: ${show(chain, 3000)}`).toBe(true);
    });
  }, TIMEOUT);

  it(`${AC[4]} a crate whose uv1 fill is 0.35, given as lod0, fails uv_fill_min naming the fill and the lod0 input that stood in for the unwrap job`, async () => {
    const crate = lowFillCrate();
    expect(Math.abs(crate.fill - LOW_FILL), 'the fixture\'s laid-out fill').toBeLessThan(0.001);
    await withWorld(async (w) => {
      const r = await runGame(w, SMALL_CRATE, [input(w, 'mesh', crate.mesh), input(w, 'lod0', crate.lod0!)]);
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      const fill = reading(r.receipt, 'uv1_fill');
      expect(fill >= 0.33 && fill <= 0.4, `uv1_fill ${fill}: ${show(r.receipt)}`).toBe(true);
      const f = finding(r.reason, 'uv_fill_min');
      expect(f, `the reason has a uv_fill_min finding: ${r.reason}`).not.toBe('');
      expect(numbersIn(f).some((n) => n >= 0.33 && n <= 0.4), `it names the fill: ${f}`).toBe(true);
      expect(f.includes('lod0'), `it names the lod0 input standing in for the unwrap job: ${f}`).toBe(true);
    });
  }, TIMEOUT);

  it(`${AC[4]} a crate with a sealed interior box of 400 triangles fails hidden_max, naming those faces by geometry.shading's face IDs and their share`, async () => {
    const crate = sealedBoxCrate();
    expect(crate.interior.length, 'the fixture\'s interior box').toBe(INTERIOR_TRIANGLES);
    await withWorld(async (w) => {
      const r = await runGame(w, SMALL_CRATE, [input(w, 'mesh', crate.mesh), input(w, 'lod0', crate.lod0!)]);
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      const share = INTERIOR_TRIANGLES / crate.triangles;
      expect(Math.abs(reading(r.receipt, 'hidden_share') - share), `hidden_share: ${show(r.receipt)}`).toBeLessThanOrEqual(0.005);
      const f = finding(r.reason, 'hidden_max');
      expect(f, `the reason has a hidden_max finding: ${r.reason}`).not.toBe('');
      const ids = [...f.matchAll(/\b(\d+):(\d+)\b/g)].map((m) => m[0]);
      expect(ids.filter((id) => crate.interior.includes(id)).length, `it names interior faces ${crate.interior[0]}…${crate.interior.at(-1)}: ${f}`).toBeGreaterThan(0);
      expect(ids.filter((id) => !crate.interior.includes(id)), `faces it names outside the interior box: ${f}`).toEqual([]);
      expect(namesNear(f, share, 0.005) || namesNear(f, 100 * share, 0.5), `it names their share ${share}: ${f}`).toBe(true);
    });
  }, TIMEOUT);
});
