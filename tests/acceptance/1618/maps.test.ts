import { describe, expect, it } from 'vitest';
import { CHARCOAL, SIZE, baseMap, expectFails, expectPasses, greyBase, meshSpec, metalMap, metallicMap, plausible, quadGlb, word } from './helpers.ts';

const NON_METAL = '#1618.8b027b58';
const METAL_DARK = '#1618.1ae668ab';
const METAL_MID = '#1618.3ffaf7ac';
const IOR = '#1618.b14f856c';

const withBase = (name: string, image: string, linear: (x: number, y: number) => number, metallic = 0) =>
  meshSpec(quadGlb({ name, metallic, baseMap: { name: image, png: greyBase(linear) } }));

describe(`${NON_METAL} non-metal base colour: under 0.02 dark, over 0.90 bright, either share above 1% fails`, () => {
  it(`${NON_METAL} a base colour map at linear 0.005 on a non-metal fails dark_share naming the material and the map; the same map at 0.04 passes`, async () => {
    const dark = await plausible(meshSpec(CHARCOAL()));
    expectFails(dark, 'charcoal, base colour 0.005', word('dark_share'), word('charcoal'), baseMap('charcoal_albedo'));
    const ok = await plausible(withBase('soot', 'soot_albedo', () => 0.04));
    expectPasses(ok, 'soot, base colour 0.04');
  });

  it(`${NON_METAL} a base colour map at linear 0.95 on a non-metal fails bright_share naming the material and the map`, async () => {
    const bright = await plausible(withBase('snow', 'snow_albedo', () => 0.95));
    expectFails(bright, 'snow, base colour 0.95', word('bright_share'), word('snow'), baseMap('snow_albedo'));
    expect(bright.messages.filter((m) => word('dark_share').test(m)), 'a bright map raises no dark_share failure').toEqual([]);
  });

  it(`${NON_METAL} the share is counted over covered texels: two dark rows of 64 (3.1%) fail dark_share, 20 dark texels (0.49%) pass`, async () => {
    const rows = await plausible(withBase('plaster', 'plaster_albedo', (_x, y) => (y < 2 ? 0.005 : 0.5)));
    expectFails(rows, 'plaster with 128 of 4,096 texels at 0.005', word('dark_share'), word('plaster'), baseMap('plaster_albedo'));
    const few = await plausible(withBase('plaster', 'plaster_albedo', (x, y) => (y === 0 && x < 20 ? 0.005 : 0.5)));
    expectPasses(few, 'plaster with 20 of 4,096 texels at 0.005');
  });
});

describe(`${METAL_DARK} metal base colour under 0.35 is metal-dark; above 1% fails`, () => {
  it(`${METAL_DARK} a metal whose base colour map is linear 0.1 fails metal_dark_share naming the material and the map; polished steel at 0.56 passes`, async () => {
    const dark = await plausible(withBase('gunmetal', 'gunmetal_albedo', () => 0.1, 1));
    expectFails(dark, 'gunmetal, metallic 1, base colour 0.1', word('metal_dark_share'), word('gunmetal'), baseMap('gunmetal_albedo'));
    const steel = await plausible(withBase('polished_steel', 'steel_albedo', () => 0.56, 1));
    expectPasses(steel, 'polished steel, metallic 1, base colour 0.56');
  });

  it(`${METAL_DARK} the same 0.1 base colour map on a non-metal passes: metal-dark counts metal texels only`, async () => {
    const dark = await plausible(withBase('gunmetal', 'gunmetal_albedo', () => 0.1, 1));
    expect(dark.outcome, 'the metal at 0.1 fails').toBe('failed');
    const slate = await plausible(withBase('slate', 'slate_albedo', () => 0.1, 0));
    expectPasses(slate, 'slate, metallic 0, base colour 0.1');
  });
});

describe(`${METAL_MID} metallic texels between 0.1 and 0.9 more than 2 texels from a 0.5 crossing are mid; above 5% fails`, () => {
  const ramp = [0.2, 0.4, 0.6, 0.8];
  const soft = (x: number): number => (x < 30 ? 0 : x > 33 ? 1 : ramp[x - 30]!);
  it(`${METAL_MID} a uniform 0.5 metallic map fails metal_mid_share naming the material and the metallic map; a binary map with a 4-texel soft edge passes`, async () => {
    const uniform = await plausible(meshSpec(quadGlb({ name: 'pewter', base: [0.56, 0.56, 0.56, 1], metallic: 1, metallicMap: { name: 'pewter_orm', png: metalMap(() => 0.5) } })));
    expectFails(uniform, 'pewter, metallic map uniformly 0.5', word('metal_mid_share'), word('pewter'), metallicMap('pewter_orm'));
    const edged = await plausible(meshSpec(quadGlb({ name: 'trim', base: [0.56, 0.56, 0.56, 1], metallic: 1, metallicMap: { name: 'trim_orm', png: metalMap((x) => soft(x)) } })));
    expectPasses(edged, `trim, metallic 0 | 1 with ${ramp.length} ramp columns (${((ramp.length * SIZE) / (SIZE * SIZE) * 100).toFixed(2)}% of texels) at the crossing`);
  });

  it(`${METAL_MID} mid texels with no 0.5 crossing near them fail: a 4-column band at 0.75 between two metal halves is mid`, async () => {
    const band = await plausible(meshSpec(quadGlb({ name: 'trim', base: [0.56, 0.56, 0.56, 1], metallic: 1, metallicMap: { name: 'trim_orm', png: metalMap((x) => (x >= 30 && x <= 33 ? 0.75 : 1)) } })));
    expect(band.outcome, `a 0.75 band crosses no 0.5, so it is ${4 * SIZE} mid texels (6.25%): ${band.messages.join(' | ')}`).toBe('failed');
    expect(band.messages.filter((m) => word('metal_mid_share').test(m) && word('trim').test(m)), 'it fails metal_mid_share naming trim').not.toEqual([]);
  });
});

describe(`${IOR} an IOR outside [1.0, 3.0] fails, naming the field`, () => {
  const glass = (ior: number) => ({ materials: { glass: { base_color: [0.5, 0.5, 0.5, 1], metallic: 0, roughness: 0.05, transmission: 1, ior } } });
  it(`${IOR} a material at ior 3.5 or 0.8 fails naming the field ior and the material; 1.0, 1.5 and 3.0 pass`, async () => {
    for (const ior of [3.5, 0.8]) {
      const out = await plausible(glass(ior));
      expectFails(out, `glass at ior ${ior}`, /\bior\b|ior_out/, word('glass'));
    }
    for (const ior of [1.0, 1.5, 3.0]) expectPasses(await plausible(glass(ior)), `glass at ior ${ior}`);
  });

  it(`${IOR} a glTF material whose KHR_materials_ior is 3.5 fails naming ior and the material`, async () => {
    const out = await plausible(meshSpec(quadGlb({ name: 'crystal', base: [0.5, 0.5, 0.5, 1], ior: 3.5 })));
    expectFails(out, 'crystal at KHR_materials_ior 3.5', /\bior|ior_out/, word('crystal'));
    expectPasses(await plausible(meshSpec(quadGlb({ name: 'crystal', base: [0.5, 0.5, 0.5, 1], ior: 1.5 }))), 'crystal at ior 1.5');
  });
});
