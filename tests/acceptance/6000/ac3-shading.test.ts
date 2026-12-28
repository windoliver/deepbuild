import { describe, expect, it } from 'vitest';
import { HELD, SUN, look, room, type Room } from './fixtures.ts';
import { AC, failsNaming, none, requireMetal, runGpu, shotsOf, drawing, useBin, useDir } from './helpers.ts';
import { movedPixels, repainted, type Shot } from './judges.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SKY_BEHIND = { fov: 60, ground: false };
const SUN_ALONE: Room = { as: 'held', ground: false, ambient: false };
const UNDER_ROOF = room({ ...SUN_ALONE, roof: true });
const SUN_OFF = room({ ...SUN_ALONE, roof: true, sun: false });
const litUnderRoof = (lit: Shot, dark: Shot): string[] =>
  [...movedPixels(lit, dark, HELD, 'with the sun on', 'with the sun off'), ...repainted(lit, dark, HELD, `the light ${SUN} reaches it under the roof`, 'with that light off')];

describe(`${AC[3]} how the scene's light falls on a held box`, () => {
  it(`${AC[3]} with the camera's own fov, nothing nearer and only the sky behind it, its pixels are those of the same box drawn as a plain item at the same world pose, byte for byte`, () => {
    requireMetal();
    const out = dir();
    const { held, plain } = shotsOf(out, { held: drawing(out, room({ ...SKY_BEHIND, as: 'held', hold: { fov: 60 } }), look()), plain: drawing(out, room({ ...SKY_BEHIND, as: 'plain' }), look()) }, (calls) => runGpu(gpu(), out, calls));
    none([...movedPixels(held, plain, HELD, 'held', 'drawn as a plain item'), ...repainted(held, plain, HELD, 'held', 'of the plain item')], 'the held box against the plain one');
  });

  it(`${AC[3]} with the sun the only light, the box under a roof that shades the eye draws the pixels it has with the sun off, and with the roof taken away it doesn't`, () => {
    requireMetal();
    const out = dir();
    const { roofed, dark, open } = shotsOf(out, { roofed: drawing(out, UNDER_ROOF, look()), dark: drawing(out, SUN_OFF, look()), open: drawing(out, room(SUN_ALONE), look()) }, (calls) => runGpu(gpu(), out, calls));
    expect(litUnderRoof(open, dark).length, `with the roof taken away the light ${SUN} reaches the box`).toBeGreaterThan(0);
    none(litUnderRoof(roofed, dark), 'the held box under the roof');
  });

  it(`${AC[3]} a planted renderer that skips the shadow maps for held items lights the box under the roof, naming the light`, () => {
    requireMetal();
    const out = dir();
    const { dark } = shotsOf(out, { dark: drawing(out, SUN_OFF, look()) }, (calls) => runGpu(gpu(), out, calls));
    const { planted } = shotsOf(out, { planted: drawing(out, UNDER_ROOF, look()) }, (calls) => runGpu(gpu(), out, calls, 'held_skips_shadow_maps'));
    failsNaming(litUnderRoof(planted, dark), SUN, 'a renderer that skips the shadow maps for held items');
  });
});
