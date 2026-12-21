import { describe, expect, it } from 'vitest';
import { FOOT, aoDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, aoPlane, expectLight, failsNaming, fmt, frameAt, framesOf, none, patchMean, requireMetal, runWithRays, useDir, useGpu, writeJson, type Planted,
} from './helpers.ts';
import { ambientOcclusion, distanceToBox, pixelOf, pointOf } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const VIEW = FOOT.view;
const PATCH = 1;
const DISTANCES = [0.01, 0.02, 0.04, 0.07, 0.1, 0.15, 0.2, 0.3, 0.5, 0.8];

function referenceAt(x: number, y: number): number {
  const [cx, cy] = pixelOf(VIEW, x, y);
  let sum = 0; let n = 0;
  for (let py = Math.round(cy) - PATCH; py <= Math.round(cy) + PATCH; py++) for (let px = Math.round(cx) - PATCH; px <= Math.round(cx) + PATCH; px++) {
    for (const [sx, sy] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] as const) {
      const [wx, wy] = pointOf(VIEW, px + sx, py + sy);
      sum += ambientOcclusion([wx, wy, 0], FOOT.reach, [FOOT.cube], 96); n++;
    }
  }
  return sum / n;
}

function occlusionFailures(planted?: Planted): string[] {
  const out = dir();
  const [reply] = runWithRays(gpu(), out, [{
    call: 'view3d', doc: writeJson(out, 'ao', aoDoc()), look: FOOT.look, size: VIEW.size, class: 'render_back', frames: 1, capture: [0], targets: ['ao'], receipt: true,
  }], planted);
  expectLight(reply!, 'rays', 'the box on the floor');
  const ao = aoPlane(out, frameAt(framesOf(reply!, 'the box on the floor'), 0, 'the box on the floor'), VIEW.size, 'the box on the floor');
  const failures: string[] = [];
  for (const d of DISTANCES) {
    const x = FOOT.cube.size[0] / 2 + d;
    const want = referenceAt(x, 0);
    const [px, py] = pixelOf(VIEW, x, 0);
    const got = patchMean(ao, px, py, PATCH);
    if (!(Math.abs(got - want) <= 0.03 * want)) failures.push(`at the foot, ${fmt(d)} m from the box, the occlusion reads ${fmt(got)}, the CPU reference ${fmt(want)} (${fmt((100 * (got - want)) / want)}%)`);
  }
  let far = 0; const notOne: string[] = [];
  for (let py = 0; py < VIEW.size[1]; py++) for (let px = 0; px < VIEW.size[0]; px++) {
    const [wx, wy] = pointOf(VIEW, px, py);
    if (distanceToBox([wx, wy, 0], FOOT.cube) <= FOOT.reach + 0.004) continue;
    far++;
    const v = ao.at(px, py);
    if (!(Math.abs(v - 1) <= 1e-6) && notOne.length < 10) notOne.push(`(${fmt(wx)}, ${fmt(wy)}) reads ${v}`);
  }
  expect(far, 'the frame holds at least 50,000 floor pixels farther than 1 m from the box').toBeGreaterThanOrEqual(50_000);
  if (notOne.length) failures.push(`points farther than 1 m from every surface read an occlusion other than 1: ${notOne.join('; ')}`);
  return failures;
}

describe(`${AC[2]} ray-traced ambient occlusion out to its length`, () => {
  it(`${AC[2]} at the foot of a box on a floor the occlusion matches the CPU reference within 3% at 10 points, and reads 1 on every pixel farther than 1 m from the box`, () => {
    requireMetal();
    none(occlusionFailures(), 'the ambient occlusion');
  }, TIMEOUT);

  it(`${AC[2]} the planted program whose occlusion rays run past their length darkens points farther than 1 m and fails, naming them`, () => {
    requireMetal();
    failsNaming(occlusionFailures('ao_rays_unbounded'), ['farther than 1 m'], 'ao_rays_unbounded');
  }, TIMEOUT);
});
