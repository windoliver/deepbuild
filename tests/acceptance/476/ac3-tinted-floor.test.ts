import { describe, it } from 'vitest';
import { TINT, tintDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, expectLight, failsNaming, fmt, frameAt, linearOf, look, none, patchMean, pct, requireMetal, runWithRays, useDir, useGpu, view3d,
  type Planted,
} from './helpers.ts';
import {
  add, filmLobeTimesCos, floorPointOf, hitBox, hitSphere, lobeTimesCos, pixelOf, reflectedRadiance, scale, sub, towardCamera, unit,
  type Radiance, type Rgb, type V3,
} from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const UP: V3 = [0, 0, 1];
const VIEW = towardCamera(TINT.cam);

const seenFromFloor: Radiance = (p, d) => {
  const lamp = hitBox(p, d, TINT.lamp); const ball = hitSphere(p, d, TINT.sphere);
  if (lamp && (ball === null || lamp.t < ball)) return [TINT.radiance, TINT.radiance, TINT.radiance];
  if (ball === null) return [0, 0, 0];
  const at = add(p, scale(d, ball));
  const f = filmLobeTimesCos(TINT.film, unit(sub(at, TINT.sphere.centre)), scale(d, -1), TINT.sun.toward);
  return [f[0] * TINT.sun.illuminance, f[1] * TINT.sun.illuminance, f[2] * TINT.sun.illuminance];
};
function floorReference(p: V3): Rgb {
  const r = reflectedRadiance(p, UP, VIEW, TINT.floor, seenFromFloor, 48);
  const sun = lobeTimesCos(TINT.floor, UP, VIEW, TINT.sun.toward);
  return [r[0] + sun[0] * TINT.sun.illuminance, r[1] + sun[1] * TINT.sun.illuminance, r[2] + sun[2] * TINT.sun.illuminance];
}

function tintFailures(planted?: Planted): string[] {
  const out = dir();
  const [reply] = runWithRays(gpu(), out, [
    view3d(out, 'tinted', tintDoc(), TINT.cam.size, { look: look({ export: 64 }), class: 'render_back', frames: 1, capture: [0], targets: ['linear'] }),
  ], planted);
  expectLight(reply!, 'rays', 'the tinted floor');
  const img = linearOf(out, frameAt(reply!, 0, 'the tinted floor'), TINT.cam.size, 'the tinted floor');
  const failures: string[] = [];
  const read = (x: number, y: number): { got: Rgb; want: Rgb } => {
    const [px, py] = pixelOf(TINT.cam, [x, y, 0]).map(Math.round) as [number, number];
    return { got: patchMean(img, px, py, 1), want: floorReference(floorPointOf(TINT.cam, px, py)) };
  };
  for (const [x, y] of TINT.lampPoints) {
    const { got, want } = read(x, y);
    if (!(Math.abs(got[0] - want[0]) <= 0.03 * want[0])) failures.push(`the floor at (${x}, ${y}) reflects the lamp at ${fmt(got[0])} in red, the CPU reference of the lobe ${fmt(want[0])} (${pct(got[0], want[0])})`);
    for (const [c, name] of [[1, 'green'], [2, 'blue']] as const) {
      if (!(got[c] < 0.01 * got[0])) failures.push(`the floor at (${x}, ${y}) reflects the lamp at ${fmt(got[c])} in ${name}, ${fmt((100 * got[c]) / got[0])}% of its red, under 1% wanted`);
    }
  }
  for (const [x, y] of TINT.spherePoints) {
    const { got, want } = read(x, y);
    if (!(Math.abs(got[0] - want[0]) <= 0.03 * want[0])) failures.push(`the iridescent sphere seen in the floor at (${x}, ${y}) reads ${fmt(got[0])} in red, the CPU reference of its thin film ${fmt(want[0])} (${pct(got[0], want[0])})`);
  }
  return failures;
}

describe(`${AC[3]} a red-tinted floor reflecting a lamp and an iridescent sphere`, () => {
  it(`${AC[3]} a black dielectric floor of ior 1.5, roughness 0.05 and specular_color [1, 0, 0] seen 20° from its normal reflects the lamp out of view in red within 3% of the CPU lobe at 10 points with green and blue under 1% of the red, and the iridescent sphere it reflects within 3% of the CPU thin film in red at 10 points`, () => {
    requireMetal();
    none(tintFailures(), 'the tinted floor');
  }, TIMEOUT);

  it(`${AC[3]} the planted hit shader that drops the film shades the reflected sphere without its thin film and fails, naming the iridescent sphere`, () => {
    requireMetal();
    failsNaming(tintFailures('hit_shader_drops_film'), ['the iridescent sphere'], 'hit_shader_drops_film');
  }, TIMEOUT);

  it(`${AC[3]} the planted ray path weighted by the untinted Fresnel reflects the lamp alike in all three channels and fails, naming the floor`, () => {
    requireMetal();
    failsNaming(tintFailures('reflection_fresnel_untinted'), ['the floor', 'in green'], 'reflection_fresnel_untinted');
  }, TIMEOUT);
});
