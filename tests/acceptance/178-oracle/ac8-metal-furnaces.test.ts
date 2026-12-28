import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, none, useDir, useGpu } from '../178/helpers.ts';
import { furnaceOf, readScene, renderFurnaces } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[8]} the upstream renderer's glossy and metallic furnace scenes, rendered as our finals`, () => {
  it(`${AC[8]} the glossy and the metallic furnace, white metal from roughness 0 to 0.95 in a uniform background, render every pixel at the background within 1% at 1,024 samples`, () => {
    const out = dir();
    const furnaces = (['glossy_furnace', 'metallic_furnace'] as const).map((name) => furnaceOf(name, readScene(name, out), out));
    for (const f of furnaces) expect(f.spheres.map((s) => s.kind), `${f.name} translates to nine white metal spheres`).toEqual(Array(9).fill('metal'));
    none(renderFurnaces(gpu(), out, furnaces), 'the upstream glossy and metallic furnaces');
  }, TIMEOUT);

  it(`${AC[8]} planted specular_without_ms_compensation fails the upstream metallic furnace, naming its roughest metal`, () => {
    const out = dir();
    const furnace = furnaceOf('metallic_furnace', readScene('metallic_furnace', out), out);
    const roughest = furnace.spheres.reduce((a, b) => (b.roughness > a.roughness ? b : a));
    failsNaming(renderFurnaces(gpu(), out, [furnace], 'specular_without_ms_compensation'), [roughest.material], 'a final that traces the specular lobe without its multiple-scattering compensation');
  }, TIMEOUT);
});
