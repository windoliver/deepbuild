import { describe, it } from 'vitest';
import {
  AC, GRAZING, PLANE_SIZE, SCREEN_SPACE, TIMEOUT, drawnOf, failsNaming, none, occlusionOff, offByMoreThan1Percent, planeDoc, planeMask, requireMetal,
  runScreenSpace, screenSpace, screenSpaceName, useDir, useGpu, writeJson, type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function planeFailures(planted?: Planted): string[] {
  const out = dir();
  const calls: JsonObject[] = [];
  for (const elevation of GRAZING) {
    const doc = writeJson(out, `plane-${elevation}`, planeDoc(elevation));
    calls.push(occlusionOff(doc, PLANE_SIZE), ...SCREEN_SPACE.map((ao) => screenSpace(doc, PLANE_SIZE, ao)));
  }
  const replies = runScreenSpace(gpu(), out, calls, planted);
  const per = 1 + SCREEN_SPACE.length;
  const failures: string[] = [];
  GRAZING.forEach((elevation, v) => {
    const at = `at ${elevation}° from grazing`;
    const reference = drawnOf(out, replies[v * per]!, PLANE_SIZE, `the plane ${at}, occlusion off`);
    const judged = planeMask(elevation, reference);
    SCREEN_SPACE.forEach((ao, k) => {
      const label = `the plane ${at}, ${screenSpaceName(ao)}`;
      const failure = offByMoreThan1Percent(reference, drawnOf(out, replies[v * per + 1 + k]!, PLANE_SIZE, label), judged, label, 'plane pixels farther than the occlusion radius from the frame\'s edge');
      if (failure) failures.push(failure);
    });
  });
  return failures;
}

describe(`${AC[1]} screen-space occlusion leaves an open plane alone at grazing views`, () => {
  it(`${AC[1]} a 100 m plane under uniform ambient, seen at 10°, 45° and 80° from grazing through look@1 ao at 8 and 16 samples, half and full resolution, keeps every pixel farther than the occlusion radius from the frame's edge within 1% of occlusion off`, () => {
    requireMetal();
    none(planeFailures(), 'the plane with screen-space occlusion');
  }, TIMEOUT);

  it(`${AC[1]} the planted occlusion that samples the hemisphere without the normal offset darkens the plane and fails, naming the view`, () => {
    requireMetal();
    failsNaming(planeFailures('ao_without_normal_offset'), ['° from grazing', 'darker'], 'ao_without_normal_offset');
  }, TIMEOUT);
});
