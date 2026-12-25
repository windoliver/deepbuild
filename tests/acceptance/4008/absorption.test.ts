import { it } from 'vitest';
import {
  AC, CAMERA, DARK_SKY, RENDERERS, TIMEOUT, ball, drawInRasterAndFinal, failsSaying, none, sceneDoc, slab, stack, sunPitched, useDir, useGpu, type Planted,
} from './helpers.ts';
import { anglePairs, deg, lightPassed, towardSunPitched, type Size } from './reference.ts';

const bin = useGpu();
const dir = useDir();
const SIZE: Size = [128, 128];
const SAMPLES = 64;
const WITHIN = 0.02;
const SUN_PITCH = -40;
const MEDIUM = { ior: 1.5, thickness: 0.01, absorption: 50 };
const PAIRS = anglePairs(SIZE, towardSunPitched(SUN_PITCH));

function offTheReference(planted?: Planted): string[] {
  const red = slab('dielectric', { ior: MEDIUM.ior, roughness: 0.1, thickness: MEDIUM.thickness, absorption: [MEDIUM.absorption, 0, 0] });
  const doc = sceneDoc('absorbing-stack', SIZE, {
    cam: CAMERA, sky: DARK_SKY, sun: sunPitched(SUN_PITCH), absorbing_stack: stack([slab('base', { roughness: 0 }), red]), ball: ball([0, 0, 0], 'absorbing_stack'),
  });
  const drawn = drawInRasterAndFinal(bin(), dir(), doc, SIZE, SAMPLES, planted);
  return RENDERERS.flatMap((renderer) => PAIRS.flatMap((pair) => {
    const [absorbed, clear] = drawn[renderer].at(pair.x, pair.y);
    const passed = absorbed / clear; const reference = lightPassed(MEDIUM, pair);
    if (Math.abs(passed - reference) <= WITHIN * reference) return [];
    const angles = `view ${deg(Math.acos(pair.cosView)).toFixed(1)}° and light ${deg(Math.acos(pair.cosLight)).toFixed(1)}°`;
    return [`${renderer} at ${angles}: slab 2 passes ${passed.toFixed(4)} of the red light where exp(-sigma_a * path_length) is ${reference.toFixed(4)}`];
  }));
}

it(`${AC[2]} slab 2, 0.01 m thick, passes exp(-sigma_a * path_length) of the red light that slab 1 sends back, within 2% of the f64 slab at 32 view and light angle pairs in raster and in a path-traced final`, () => {
  none(offTheReference(), 'the absorbing slab against the f64 slab');
}, TIMEOUT);

it(`${AC[2]} planted slab_absorption_ignored passes all the red light and fails in raster and in a path-traced final`, () => {
  failsSaying(offTheReference('slab_absorption_ignored'), [...RENDERERS], 'a slab whose medium takes nothing');
}, TIMEOUT);
