import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, aoPlane, expectLight, failsNaming, fmt, frameAt, framesOf, none, requireMetal, runWithRays, useDir, useGpu, writeJson,
  type Planted, type Plane,
} from '../475/helpers.ts';
import { distanceToBox, pixelOf, pointOf } from '../475/reference.ts';
import { OCCLUSION, occlusionDoc } from './scenes.ts';
import { useUpstreamOcclusion } from './upstream.ts';

const gpu = useGpu();
const dir = useDir();
const reference = useUpstreamOcclusion({ ...OCCLUSION, samples: 512, aoSamples: 16 });
const VIEW = OCCLUSION.view;
const ACROSS = 1;
const ALONG = 20;
const DISTANCES = [0.01, 0.025, 0.045, 0.07, 0.1, 0.15, 0.22, 0.32, 0.48, 0.7];
const PAST_REACH = OCCLUSION.reach + 0.005;

function stripMean(plane: Plane, cx: number, cy: number): number {
  let sum = 0; let n = 0;
  for (let y = Math.round(cy) - ALONG; y <= Math.round(cy) + ALONG; y++) for (let x = Math.round(cx) - ACROSS; x <= Math.round(cx) + ACROSS; x++) { sum += plane.at(x, y); n++; }
  return sum / n;
}

function occlusionFailures(planted?: Planted): string[] {
  const upstream = reference();
  const out = dir();
  const [reply] = runWithRays(gpu(), out, [{
    call: 'view3d', doc: writeJson(out, 'oracle-ao-foot', occlusionDoc()), look: OCCLUSION.look, size: VIEW.size, class: 'render_back',
    frames: 1, capture: [0], targets: ['ao'], receipt: true,
  }], planted);
  expectLight(reply!, 'rays', 'the box on the floor');
  const ours = aoPlane(out, frameAt(framesOf(reply!, 'the box on the floor'), 0, 'the box on the floor'), VIEW.size, 'the box on the floor');
  const failures: string[] = [];
  const [, centreRow] = pixelOf(VIEW, 0, 0);
  for (const d of DISTANCES) {
    const [px, py] = pixelOf(VIEW, OCCLUSION.box.centre[0] + OCCLUSION.box.size[0] / 2 + d, 0);
    const want = stripMean(upstream, px, py);
    const got = stripMean(ours, px, py);
    if (!(Math.abs(got - want) <= 0.03 * want)) failures.push(`at the foot, ${fmt(d)} m from the box, our occlusion reads ${fmt(got)}, the upstream renderer's CPU render ${fmt(want)} (${fmt((100 * (got - want)) / want)}%)`);
  }
  let far = 0; const differ: string[] = [];
  for (let y = Math.round(centreRow) - ALONG; y <= Math.round(centreRow) + ALONG; y++) for (let x = 0; x < VIEW.size[0]; x++) {
    const [wx, wy] = pointOf(VIEW, x, y);
    if (distanceToBox([wx, wy, 0], OCCLUSION.box) <= PAST_REACH) continue;
    far++;
    expect(upstream.at(x, y), `the upstream renderer reads 1 at (${fmt(wx)}, ${fmt(wy)}), farther than 1 m from the box`).toBe(1);
    const v = ours.at(x, y);
    if (!(Math.abs(v - 1) <= 1e-6) && differ.length < 10) differ.push(`(${fmt(wx)}, ${fmt(wy)}) reads ${v}`);
  }
  expect(far, 'the compared rows hold at least 15,000 floor pixels farther than 1 m from the box').toBeGreaterThanOrEqual(15_000);
  if (differ.length) failures.push(`at pixels farther than 1 m from the box, where the upstream renderer reads 1, ours reads otherwise: ${differ.join('; ')}`);
  return failures;
}

describe(`${AC[2]} ray-traced ambient occlusion out to its length against the upstream renderer's CPU render`, () => {
  it(`${AC[2]} at the foot of a box on a floor our occlusion matches the upstream renderer's CPU render within 3% at 10 points, and reads 1 where it reads 1, farther than 1 m from every surface`, () => {
    requireMetal();
    none(occlusionFailures(), 'the ambient occlusion against the upstream renderer');
  }, TIMEOUT);

  it(`${AC[2]} the planted program whose occlusion rays run past their length darkens the floor farther than 1 m and fails, naming those pixels`, () => {
    requireMetal();
    failsNaming(occlusionFailures('ao_rays_unbounded'), ['farther than 1 m'], 'ao_rays_unbounded');
  }, TIMEOUT);
});
