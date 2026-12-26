import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, failsNaming, finalCall, frameAt, framesOf, furnaceFailures, idsOf, linearOf, none, project, runFinals, sub, uniformHdr, useDir, useGpu, windowMean,
  writeJson, type Planted,
} from '../178/helpers.ts';
import { AC8, CRITERION_ROUGHEST, METAL_SCENE, metalFurnace, readUpstreamScene } from './upstream.ts';

const gpu = useGpu();
const dir = useDir();

function upstreamMetalFurnace(planted?: Planted): { failures: string[]; roughestCentre: number; roughest: string } {
  const read = readUpstreamScene(METAL_SCENE);
  const out = dir(); const env = uniformHdr(out); const furnace = metalFurnace(read, env.sha);
  const roughest = furnace.spheres.find((s) => s.material === `metal_r${CRITERION_ROUGHEST * 1000}`);
  expect(roughest, 'the upstream grid holds a sphere at the criterion\'s roughness 1').toBeDefined();
  expect(furnace.spheres.map((s) => s.material), 'the upstream grid holds the criterion\'s roughnesses 0 and 0.5').toEqual(expect.arrayContaining(['metal_r0', 'metal_r500']));
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'oracle-metal-furnace', furnace.doc), { path: { samples: 1024 }, size: furnace.size, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted);
  const frame = frameAt(framesOf(reply!, 'the upstream metal furnace'), 0, 'the upstream metal furnace');
  const img = linearOf(out, frame, furnace.size, 'the upstream metal furnace');
  return {
    failures: furnaceFailures(img, idsOf(out, frame, 'the upstream metal furnace'), furnace.doc),
    roughestCentre: windowMean(img, project(furnace.cam, roughest!.centre), 1), roughest: roughest!.material,
  };
}

describe(`${AC8} the upstream metal furnace's white metal spheres`, () => {
  it(`${AC8} the upstream metal furnace's nine white metal spheres, roughness 0 to 1, in a furnace of radiance 1 render every pixel at 1 within 1% at 1,024 samples`, () => {
    none(upstreamMetalFurnace().failures, 'the upstream metal furnace as our final');
  }, TIMEOUT);

  it(`${AC8} planted specular_without_ms_compensation renders the upstream grid's roughness 1 sphere's centre at 1 − ln 2 and fails, naming its material`, () => {
    const planted = upstreamMetalFurnace('specular_without_ms_compensation');
    expect(Math.abs(planted.roughestCentre - (1 - Math.LN2)), `the roughness 1 sphere's centre without multiple-scattering compensation reads 1 − ln 2 ≈ 0.307, not ${planted.roughestCentre}`).toBeLessThan(0.02);
    failsNaming(planted.failures, [planted.roughest], 'the upstream metal furnace traced without multiple-scattering compensation');
  }, TIMEOUT);
});
