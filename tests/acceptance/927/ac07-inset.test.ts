import { describe, expect, it } from 'vitest';
import { CRATE_HALF, TURNED_CRATE, assetScene, fromAsset, staticWorld } from './fixtures.ts';
import { AC, TIMEOUT, agreeCall, agreeFailsNaming, agreePasses, agreedOf, builtOf, builtShape, builtShapesCall, physicsOn, prebuild, show } from './helpers.ts';

prebuild();

const INSET = 0.01;
const shrunk = () => assetScene([TURNED_CRATE], { crate_w: staticWorld({ crate: { kind: 'box', from: fromAsset(TURNED_CRATE, 'crate'), inset: INSET } }) });

describe(`${AC[7]} inset shrinks a built shape and physics.agree accepts a hit up to the inset after the drawn one`, () => {
  it(`${AC[7]} a crate box with inset: 0.01 is shrunk by 1 cm along its normals and passes physics.agree`, () => {
    const s = shrunk();
    const [built, agreed] = physicsOn([builtShapesCall(s), agreeCall(s, ['crate'])]);
    const half = builtShape(builtOf(built, 'the shrunk crate'), 'crate', 'box', 'the shrunk crate')['half'] as number[];
    const want = CRATE_HALF.map((h) => h - INSET).sort((a, b) => a - b);
    expect(Array.isArray(half) && [...half].sort((a, b) => a - b).every((h, i) => Math.abs(h - want[i]!) <= 0.001), `the shrunk box's half extents ${show(half)} are the crate's less 1 cm`).toBe(true);
    agreePasses(agreedOf(agreed, 'the shrunk crate'), 'the shrunk crate');
  }, TIMEOUT);

  it(`${AC[7]} the same shrunk box declared with inset 0 (inset_declared_zero) fails physics.agree, naming the ray and the gap`, () => {
    const [agreed] = physicsOn([agreeCall(shrunk(), ['crate'])], 'inset_declared_zero');
    agreeFailsNaming(agreedOf(agreed, 'the shrunk crate declared with inset 0'), 'crate', 'the shrunk crate declared with inset 0', 0.009);
  }, TIMEOUT);
});
