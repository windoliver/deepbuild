import { describe, expect, it } from 'vitest';
import { CHARCOAL, SNOW, expectFails, expectPasses, meshSpec, plantedSnow, plausible, show, studioPresets, word } from './helpers.ts';

const PRESETS = '#1618.cdb56d52';
const STYLIZED = '#1618.c3913912';

describe(`${PRESETS} every studio@1 material preset passes material.plausible; a planted preset at base colour 0.98 fails`, () => {
  it(`${PRESETS} each studio@1 material preset, checked on its own, passes material.plausible`, async () => {
    const { materials } = studioPresets();
    const failing: string[] = [];
    for (const [name, m] of Object.entries(materials)) {
      const out = await plausible({ materials: { [name]: m } });
      if (out.outcome !== 'passed' || out.messages.length) failing.push(`${name}: ${String(out.outcome)} ${out.messages.join(' | ') || show(out.raw, 300)}`);
    }
    expect(failing, `every one of the ${Object.keys(materials).length} studio@1 presets passes`).toEqual([]);
    expectPasses(await plausible({ materials }), 'all studio@1 presets checked together');
  });

  it(`${PRESETS} a planted non-metal preset with base colour 0.98 beside the studio@1 presets fails bright_share naming it`, async () => {
    const { materials } = studioPresets();
    const out = await plausible({ materials: { ...materials, [SNOW]: plantedSnow(materials) } });
    expectFails(out, `the presets with ${SNOW} at base colour 0.98`, word('bright_share'), word(SNOW));
    const others = out.messages.filter((m) => !word(SNOW).test(m));
    expect(others, 'no failure names a shipped preset').toEqual([]);
  });
});

describe(`${STYLIZED} on a pbr: stylized look material.plausible is a reading for the look's items: listed, failing none`, () => {
  it(`${STYLIZED} the charcoal map that fails under a physical look is, under pbr: stylized, a reading listed with dark_share and the material, and nothing fails`, async () => {
    const physical = await plausible(meshSpec(CHARCOAL(), { look: { pbr: 'physical' } }));
    expectFails(physical, 'charcoal under pbr: physical', word('dark_share'), word('charcoal'));
    const stylized = await plausible(meshSpec(CHARCOAL(), { look: { pbr: 'stylized' } }));
    expect(stylized.outcome, `under pbr: stylized nothing fails: ${show(stylized.raw)}`).not.toBe('failed');
    expect(stylized.readings.filter((r) => word('dark_share').test(r) && word('charcoal').test(r)), `the readings list dark_share for charcoal: ${show(stylized.raw)}`).not.toEqual([]);
  });

  it(`${STYLIZED} a stylized look never turns the check into a silent pass: a material at base colour 0.98 and ior 3.5 lists its bright_share and ior_out readings`, async () => {
    const out = await plausible({ materials: { snowglass: { base_color: [0.98, 0.98, 0.98, 1], metallic: 0, ior: 3.5 } }, look: { pbr: 'stylized' } });
    expect(out.outcome, `nothing fails: ${show(out.raw)}`).not.toBe('failed');
    for (const share of ['bright_share', 'ior_out']) {
      expect(out.readings.filter((r) => word(share).test(r) && word('snowglass').test(r)), `the readings list ${share} for snowglass: ${show(out.raw)}`).not.toEqual([]);
    }
  });
});
