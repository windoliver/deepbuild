import { describe, it } from 'vitest';
import {
  AC, SCREEN_SPACE, SPHERE_SIZE, TIMEOUT, drawnOf, failsNaming, moreThan2pxInside, none, occlusionOff, offByMoreThan1Percent, requireMetal,
  runScreenSpace, screenSpace, screenSpaceName, sphereDoc, useDir, useGpu, writeJson, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function sphereFailures(planted?: Planted): string[] {
  const out = dir();
  const doc = writeJson(out, 'sphere', sphereDoc());
  const replies = runScreenSpace(gpu(), out, [occlusionOff(doc, SPHERE_SIZE), ...SCREEN_SPACE.map((ao) => screenSpace(doc, SPHERE_SIZE, ao))], planted);
  const reference = drawnOf(out, replies[0]!, SPHERE_SIZE, 'the sphere, occlusion off');
  const judged = moreThan2pxInside(reference, 'ball');
  const failures: string[] = [];
  SCREEN_SPACE.forEach((ao, k) => {
    const label = `the sphere, ${screenSpaceName(ao)}`;
    const failure = offByMoreThan1Percent(reference, drawnOf(out, replies[1 + k]!, SPHERE_SIZE, label), judged, label, 'pixels more than 2 px inside its silhouette');
    if (failure) failures.push(failure);
  });
  return failures;
}

describe(`${AC[2]} screen-space occlusion leaves a convex sphere's limb alone`, () => {
  it(`${AC[2]} a unit sphere alone under uniform ambient, through look@1 ao at 8 and 16 samples, half and full resolution, keeps every pixel more than 2 px inside its silhouette in the object-ID pass within 1% of occlusion off`, () => {
    requireMetal();
    none(sphereFailures(), 'the sphere with screen-space occlusion');
  }, TIMEOUT);

  it(`${AC[2]} the planted pass that counts depth samples behind the silhouette as occluders darkens the limb and fails`, () => {
    requireMetal();
    failsNaming(sphereFailures('ao_counts_behind_silhouette'), ['darker'], 'ao_counts_behind_silhouette');
  }, TIMEOUT);
});
