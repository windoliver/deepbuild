import { describe, it } from 'vitest';
import { FLOOR, floorDoc, floorLobe } from './fixtures.ts';
import {
  AC, TIMEOUT, decodePng, expectLight, failsNaming, finalPng, fmt, frameAt, linearOf, look, none, patchMean, pct, requireMetal, runWithRays,
  useDir, useGpu, view3d, type Planted,
} from './helpers.ts';
import { floorPointOf, hitBox, pixelOf, reflectedRadiance, towardCamera, type Radiance } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const CHANNELS = ['red', 'green', 'blue'];
const lampSeen: Radiance = (p, d) => (hitBox(p, d, FLOOR.lamp) ? [FLOOR.radiance, FLOOR.radiance, FLOOR.radiance] : [0, 0, 0]);

function floorFailures(planted?: Planted): string[] {
  const out = dir();
  const still = { look: look({ export: 64 }), class: 'render_back', frames: 1, capture: [0] };
  const [smooth, rough, roughOff] = runWithRays(gpu(), out, [
    view3d(out, 'smooth', floorDoc(FLOOR.smooth), FLOOR.cam.size, { ...still, targets: ['linear'] }),
    view3d(out, 'rough', floorDoc(FLOOR.rough), FLOOR.cam.size, { ...still, targets: ['final'] }),
    view3d(out, 'rough-off', floorDoc(FLOOR.rough), FLOOR.cam.size, { ...still, targets: ['final'], rays: 'off' }),
  ], planted);
  expectLight(smooth!, 'rays', 'the floor at roughness 0.05');
  expectLight(rough!, 'rays', 'the floor at roughness 0.8');
  expectLight(roughOff!, 'without_history', 'the floor at roughness 0.8 drawn without rays');
  const failures: string[] = [];
  const img = linearOf(out, frameAt(smooth!, 0, 'the floor at roughness 0.05'), FLOOR.cam.size, 'the floor at roughness 0.05');
  for (const [x, y] of FLOOR.points) {
    const [px, py] = pixelOf(FLOOR.cam, [x, y, 0]).map(Math.round) as [number, number];
    const want = reflectedRadiance(floorPointOf(FLOOR.cam, px, py), [0, 0, 1], towardCamera(FLOOR.cam), floorLobe(FLOOR.smooth), lampSeen, 64);
    const got = patchMean(img, px, py, 1);
    got.forEach((g, c) => {
      if (!(Math.abs(g - want[c]!) <= 0.03 * want[c]!)) failures.push(`roughness 0.05: the floor at (${x}, ${y}) reflects the lamp at ${fmt(g)} in ${CHANNELS[c]}, the CPU reference ${fmt(want[c]!)} (${pct(g, want[c]!)})`);
    });
  }
  const a = decodePng(finalPng(out, frameAt(rough!, 0, 'the floor at roughness 0.8'), 'the floor at roughness 0.8'));
  const b = decodePng(finalPng(out, frameAt(roughOff!, 0, 'the floor without rays'), 'the floor without rays'));
  let worst = 0; let at = 0;
  for (let i = 0; i < a.rgba.length; i++) { const d = Math.abs(a.rgba[i]! - b.rgba[i]!); if (d > worst) { worst = d; at = i; } }
  const px = Math.floor(at / 4);
  if (worst > 1) failures.push(`roughness 0.8: the frame drawn with rays is ${worst} code values off the frame drawn without them at pixel (${px % a.width}, ${Math.floor(px / a.width)})`);
  return failures;
}

describe(`${AC[1]} a floor reflecting a lamp behind the camera`, () => {
  it(`${AC[1]} at roughness 0.05 the floor reflects the lamp above the camera within 3% of the CPU lobe reference at 10 points, and at roughness 0.8 it equals the frame drawn without rays within 1 code value`, () => {
    requireMetal();
    none(floorFailures(), 'the floor reflecting the lamp');
  }, TIMEOUT);

  it(`${AC[1]} the planted program tracing reflections past max_roughness shows the lamp in the floor at roughness 0.8 and fails, naming roughness 0.8`, () => {
    requireMetal();
    failsNaming(floorFailures('reflections_past_max_roughness'), ['roughness 0.8'], 'reflections_past_max_roughness');
  }, TIMEOUT);
});
