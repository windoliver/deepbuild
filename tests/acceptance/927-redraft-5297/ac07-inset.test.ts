import { describe, it } from 'vitest';
import { TURNED_CRATE, assetScene, fromAsset, staticWorld } from '../927/fixtures.ts';
import { AC, TIMEOUT, agreeCall, agreeFailsNaming, agreedOf } from '../927/helpers.ts';
import { envPlantsOn, prebuildWithEnvPlants } from './env-plants.ts';

prebuildWithEnvPlants();

const INSET = 0.01;
const shrunk = () => assetScene([TURNED_CRATE], { crate_w: staticWorld({ crate: { kind: 'box', from: fromAsset(TURNED_CRATE, 'crate'), inset: INSET } }) });

describe(`${AC[7]} inset shrinks a built shape and physics.agree accepts a hit up to the inset after the drawn one (redraft 5297)`, () => {
  it(`${AC[7]} the same shrunk box declared with inset 0 (inset_declared_zero) fails physics.agree, naming the ray and the gap (redraft 5297)`, () => {
    const [agreed] = envPlantsOn([agreeCall(shrunk(), ['crate'])], 'inset_declared_zero');
    agreeFailsNaming(agreedOf(agreed, 'the shrunk crate declared with inset 0'), 'crate', 'the shrunk crate declared with inset 0', 0.009);
  }, TIMEOUT);
});
