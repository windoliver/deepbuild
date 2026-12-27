import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, none, useDir, useGpu } from '../178/helpers.ts';
import { NEAR_CLEAR, furnaceOf, readScene, renderFurnaces, type Furnace } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function nearClearGlass(out: string): Furnace {
  const furnace = furnaceOf('glass_furnace', readScene('glass_furnace', out), out, (s) => s.roughness <= NEAR_CLEAR + 1e-6);
  expect(furnace.spheres.map((s) => Math.round(s.ior * 10) / 10).sort((a, b) => a - b), 'the glass furnace keeps its near-clear glass at ior 1.1, 1.5 and 2.5').toEqual([1.1, 1.5, 2.5]);
  return furnace;
}

describe(`${AC[9]} the upstream renderer's glass furnace scene, rendered as our final`, () => {
  it(`${AC[9]} the glass furnace's near-clear glass at ior 1.1, 1.5 and 2.5 in a uniform background renders every pixel at the background within 1% at 1,024 samples`, () => {
    const out = dir();
    none(renderFurnaces(gpu(), out, [nearClearGlass(out)]), 'the upstream glass furnace');
  }, TIMEOUT);

  it(`${AC[9]} planted path_cut_short fails the upstream glass furnace, naming its glass of ior 2.5`, () => {
    const out = dir();
    const furnace = nearClearGlass(out);
    const densest = furnace.spheres.reduce((a, b) => (b.ior > a.ior ? b : a));
    failsNaming(renderFurnaces(gpu(), out, [furnace], 'path_cut_short'), [densest.material], 'a final whose paths stop after 2 bounces, before light leaves the glass by its inner reflections');
  }, TIMEOUT);
});
