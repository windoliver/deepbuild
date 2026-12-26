import { describe, it } from 'vitest';
import { RECT, rectBlock, rectDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, expectLight, failsNaming, fmt, frameAt, framesOf, linearRed, none, patchMean, requireMetal, runWithRays, useDir, useGpu, writeJson,
  type JsonObject, type Planted, type Plane, type V3,
} from './helpers.ts';
import { pathTracedFloorIrradiance, penumbraWidth, pixelOf, pointOf, unoccludedFloorIrradiance } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const VIEW = RECT.view;
const PATCH = 3;
const POINTS: [number, number][] = [
  ...Array.from({ length: 16 }, (_, k): [number, number] => [0.34 + 0.0025 * k, 0]),
  [0.39, 0], [0.4, 0.01], [0.41, -0.01], [0.42, 0],
];

function floorRadianceAt(p: V3, h: number): number {
  const [cx, cy] = pixelOf(VIEW, p[0], p[1]);
  let sum = 0; let n = 0;
  for (let y = Math.round(cy) - PATCH; y <= Math.round(cy) + PATCH; y++) for (let x = Math.round(cx) - PATCH; x <= Math.round(cx) + PATCH; x++) {
    for (const [sx, sy] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] as const) {
      const [wx, wy] = pointOf(VIEW, x + sx, y + sy);
      sum += (RECT.rho / Math.PI) * pathTracedFloorIrradiance(RECT.light, [wx, wy, 0], [rectBlock(h)], 64); n++;
    }
  }
  return sum / n;
}

function widthOf(plane: Plane): number {
  const [x0] = pixelOf(VIEW, RECT.foot / 2 + 0.0008, 0);
  const [, row] = pixelOf(VIEW, 0, 0);
  const profile: number[] = [];
  for (let x = Math.ceil(x0); x < VIEW.size[0]; x++) {
    let v = 0;
    for (let y = Math.round(row) - 3; y <= Math.round(row) + 3; y++) {
      const [wx, wy] = pointOf(VIEW, x, y);
      v += plane.at(x, y) / ((RECT.rho / Math.PI) * unoccludedFloorIrradiance(RECT.light, [wx, wy, 0]));
    }
    profile.push(v / 7);
  }
  return penumbraWidth(profile, VIEW.width / VIEW.size[0]);
}

function shadowFailures(planted?: Planted): string[] {
  const out = dir();
  const call = (h: number): JsonObject => ({
    call: 'view3d', doc: writeJson(out, `rect-${h}`, rectDoc(h)), look: RECT.look, size: VIEW.size, class: 'render_back',
    frames: 1, capture: [0], targets: ['linear'], receipt: true,
  });
  const [low, high] = runWithRays(gpu(), out, [call(RECT.heights.low), call(RECT.heights.high)], planted);
  expectLight(low!, 'rays', 'the box 0.05 m tall');
  expectLight(high!, 'rays', 'the box 0.3 m tall');
  const lowPlane = linearRed(out, frameAt(framesOf(low!, 'the low box'), 0, 'the low box'), VIEW.size, 'the low box');
  const highPlane = linearRed(out, frameAt(framesOf(high!, 'the high box'), 0, 'the high box'), VIEW.size, 'the high box');
  const failures: string[] = [];
  for (const [x, y] of POINTS) {
    const want = floorRadianceAt([x, y, 0], RECT.heights.high);
    const [px, py] = pixelOf(VIEW, x, y);
    const got = patchMean(highPlane, px, py, PATCH);
    if (!(Math.abs(got - want) <= 0.03 * want)) failures.push(`the point (${fmt(x)}, ${fmt(y)}) reads illuminance ${fmt((Math.PI * got) / RECT.rho)} lx, the CPU path tracer ${fmt((Math.PI * want) / RECT.rho)} lx (${fmt((100 * (got - want)) / want)}%)`);
  }
  const wLow = widthOf(lowPlane); const wHigh = widthOf(highPlane);
  if (!(wHigh >= 3 * wLow)) failures.push(`the penumbra is ${fmt(wLow * 1000)} mm wide under the 0.05 m box and ${fmt(wHigh * 1000)} mm under the 0.3 m box: it widens ${fmt(wHigh / wLow)} times, at least 3 wanted`);
  return failures;
}

describe(`${AC[1]} the rect light's ray-traced shadow against a CPU path tracer`, () => {
  it(`${AC[1]} a 0.3 × 0.3 m rect light 2 m up, 256 samples of 4 shadow rays: the shadow's illuminance at 20 points within 3% of the f64 path tracer, and the penumbra 3 times wider as the box rises from 0.05 m to 0.3 m`, () => {
    requireMetal();
    none(shadowFailures(), 'the rect light\'s shadow');
  }, TIMEOUT);

  it(`${AC[1]} the planted program whose shadow rays all aim at the light's centre casts a hard shadow and fails, naming the penumbra`, () => {
    requireMetal();
    failsNaming(shadowFailures('shadow_rays_to_centre'), ['penumbra'], 'shadow_rays_to_centre');
  }, TIMEOUT);
});
