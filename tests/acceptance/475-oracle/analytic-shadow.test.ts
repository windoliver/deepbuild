import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, expectLight, failsNaming, fmt, frameAt, framesOf, linearRed, none, patchMean, requireMetal, runWithRays, useDir, useGpu, writeJson,
  type JsonObject, type Planted, type Plane, type V3,
} from '../475/helpers.ts';
import { pixelOf, pointOf, unoccludedFloorIrradiance } from '../475/reference.ts';
import { SHADOW, shadowDoc } from './scenes.ts';

const gpu = useGpu();
const dir = useDir();
const VIEW = SHADOW.view;
const LIGHT = SHADOW.light;
const SIDE = SHADOW.foot / 2;
const PATCH = 3;
const SUB = [-0.375, -0.125, 0.125, 0.375];
const POINTS: [number, number][] = Array.from({ length: 20 }, (_, k) => [0.285 + 0.0025 * k, k % 2 === 0 ? 0.012 : -0.012]);

function closedFormIrradiance(p: V3, h: number): number {
  const x1 = LIGHT.centre[0] - LIGHT.size[0] / 2; const x2 = LIGHT.centre[0] + LIGHT.size[0] / 2;
  const cut = p[0] - ((LIGHT.centre[2] - p[2]) / h) * (p[0] - SIDE);
  const from = Math.max(x1, cut);
  if (from >= x2) return 0;
  return unoccludedFloorIrradiance({ centre: [(from + x2) / 2, LIGHT.centre[1], LIGHT.centre[2]], size: [x2 - from, LIGHT.size[1]], radiance: LIGHT.radiance }, p);
}

function closedFormRadiance(cx: number, cy: number, h: number): number {
  let sum = 0; let n = 0;
  for (let y = Math.round(cy) - PATCH; y <= Math.round(cy) + PATCH; y++) for (let x = Math.round(cx) - PATCH; x <= Math.round(cx) + PATCH; x++) {
    for (const sy of SUB) for (const sx of SUB) {
      const [wx, wy] = pointOf(VIEW, x + sx, y + sy);
      sum += (SHADOW.rho / Math.PI) * closedFormIrradiance([wx, wy, 0], h); n++;
    }
  }
  return sum / n;
}

function tenToNinety(plane: Plane): number {
  const [, row] = pixelOf(VIEW, 0, 0);
  const xs: number[] = []; const vs: number[] = [];
  for (let x = 0; x < VIEW.size[0]; x++) {
    const [wx] = pointOf(VIEW, x - 0.5, 0);
    if (wx <= SIDE) continue;
    let v = 0;
    for (let y = Math.round(row) - PATCH; y <= Math.round(row) + PATCH; y++) {
      const [px, py] = pointOf(VIEW, x, y);
      v += plane.at(x, y) / ((SHADOW.rho / Math.PI) * unoccludedFloorIrradiance(LIGHT, [px, py, 0]));
    }
    xs.push(pointOf(VIEW, x, 0)[0]); vs.push(v / (2 * PATCH + 1));
  }
  const crossing = (level: number): number => {
    const i = vs.findIndex((v) => v >= level);
    if (i <= 0) return NaN;
    return xs[i - 1]! + ((level - vs[i - 1]!) / (vs[i]! - vs[i - 1]!)) * (xs[i]! - xs[i - 1]!);
  };
  return crossing(0.9) - crossing(0.1);
}

function shadowFailures(planted?: Planted): string[] {
  const out = dir();
  const call = (h: number): JsonObject => ({
    call: 'view3d', doc: writeJson(out, `oracle-rect-${h}`, shadowDoc(h)), look: SHADOW.look, size: VIEW.size, class: 'render_back',
    frames: 1, capture: [0], targets: ['linear'], receipt: true,
  });
  const [low, high] = runWithRays(gpu(), out, [call(SHADOW.heights.low), call(SHADOW.heights.high)], planted);
  expectLight(low!, 'rays', 'the box 0.05 m tall');
  expectLight(high!, 'rays', 'the box 0.3 m tall');
  const lowPlane = linearRed(out, frameAt(framesOf(low!, 'the low box'), 0, 'the low box'), VIEW.size, 'the low box');
  const highPlane = linearRed(out, frameAt(framesOf(high!, 'the high box'), 0, 'the high box'), VIEW.size, 'the high box');
  const failures: string[] = [];
  for (const [x, y] of POINTS) {
    const [px, py] = pixelOf(VIEW, x, y);
    const want = closedFormRadiance(px, py, SHADOW.heights.high);
    const got = patchMean(highPlane, px, py, PATCH);
    if (!(Math.abs(got - want) <= 0.03 * want)) {
      failures.push(`at (${fmt(x)}, ${fmt(y)}) the floor's illuminance reads ${fmt((Math.PI * got) / SHADOW.rho)} lx, the closed form over the light's unblocked part ${fmt((Math.PI * want) / SHADOW.rho)} lx (${fmt((100 * (got - want)) / want)}%)`);
    }
  }
  const wLow = tenToNinety(lowPlane); const wHigh = tenToNinety(highPlane);
  if (!(wHigh >= 3 * wLow)) failures.push(`the penumbra (10% to 90% of the unshadowed light) is ${fmt(wLow * 1000)} mm wide beside the 0.05 m box and ${fmt(wHigh * 1000)} mm beside the 0.3 m box: it widens ${fmt(wHigh / wLow)} times, at least 3 wanted`);
  return failures;
}

describe(`${AC[1]} the rect light's ray-traced shadow against the closed-form illuminance of an analytic scene`, () => {
  it(`${AC[1]} a 0.3 × 0.3 m rect light 2 m up at 256 samples of 4 shadow rays: the shadow's illuminance at 20 points matches the closed form over the light's unblocked part within 3%, and the penumbra widens at least 3 times as the box rises from 0.05 m to 0.3 m`, () => {
    requireMetal();
    none(shadowFailures(), 'the rect light\'s shadow against the closed form');
  }, TIMEOUT);

  it(`${AC[1]} the planted program whose shadow rays all aim at the light's centre casts a hard edge and fails, naming the penumbra`, () => {
    requireMetal();
    failsNaming(shadowFailures('shadow_rays_to_centre'), ['penumbra'], 'shadow_rays_to_centre');
  }, TIMEOUT);
});
