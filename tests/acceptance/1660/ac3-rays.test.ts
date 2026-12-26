import { describe, it } from 'vitest';
import {
  AC, GRAZING, PLANE_SIZE, SPHERE_SIZE, TIMEOUT, drawnOf, expectRays, failsNaming, moreThan2pxInside, none, occlusionOff, offByMoreThan1Percent, planeDoc,
  planeMask, rayTraced, requireMetal, runWithRays, sphereDoc, useDir, useGpu, writeJson, type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function rayFailures(planted?: Planted): { plane: string[]; sphere: string[] } {
  const out = dir();
  const calls: JsonObject[] = [];
  for (const elevation of GRAZING) {
    const doc = writeJson(out, `plane-${elevation}`, planeDoc(elevation));
    calls.push(occlusionOff(doc, PLANE_SIZE), rayTraced(doc, PLANE_SIZE));
  }
  const sphere = writeJson(out, 'sphere', sphereDoc());
  calls.push(occlusionOff(sphere, SPHERE_SIZE), rayTraced(sphere, SPHERE_SIZE));
  const replies = runWithRays(gpu(), out, calls, planted);
  const plane: string[] = [];
  GRAZING.forEach((elevation, v) => {
    const at = `at ${elevation}° from grazing`;
    const reference = drawnOf(out, replies[2 * v]!, PLANE_SIZE, `the plane ${at}, occlusion off`);
    const label = `the plane ${at}, ray-traced occlusion`;
    const drawn = drawnOf(out, replies[2 * v + 1]!, PLANE_SIZE, label);
    expectRays(replies[2 * v + 1]!, label);
    const failure = offByMoreThan1Percent(reference, drawn, planeMask(elevation, reference), label, 'plane pixels farther than the occlusion radius from the frame\'s edge');
    if (failure) plane.push(failure);
  });
  const s = 2 * GRAZING.length;
  const reference = drawnOf(out, replies[s]!, SPHERE_SIZE, 'the sphere, occlusion off');
  const drawn = drawnOf(out, replies[s + 1]!, SPHERE_SIZE, 'the sphere, ray-traced occlusion');
  expectRays(replies[s + 1]!, 'the sphere, ray-traced occlusion');
  const failure = offByMoreThan1Percent(reference, drawn, moreThan2pxInside(reference, 'ball'), 'the sphere, ray-traced occlusion', 'pixels more than 2 px inside its silhouette');
  return { plane, sphere: failure ? [failure] : [] };
}

describe(`${AC[3]} ray-traced occlusion leaves the open plane and the sphere alone`, () => {
  it(`${AC[3]} on this Mac's adapter, ray-traced occlusion keeps the plane at 10°, 45° and 80° from grazing and the sphere inside its silhouette within 1% of occlusion off, or reads BLOCKED naming the adapter when it grants no ray queries`, () => {
    requireMetal();
    const { plane, sphere } = rayFailures();
    none([...plane, ...sphere], 'the plane and the sphere with ray-traced occlusion');
  }, TIMEOUT);

  it(`${AC[3]} the planted occlusion rays that leave from the surface with no offset darken the plane and the sphere and fail, naming the view`, () => {
    requireMetal();
    const { plane, sphere } = rayFailures('ao_rays_without_offset');
    failsNaming(plane, ['° from grazing', 'darker'], 'ao_rays_without_offset on the plane');
    failsNaming(sphere, ['darker'], 'ao_rays_without_offset on the sphere');
  }, TIMEOUT);
});
