import { describe, expect, it } from 'vitest';
import {
  AC, FBM2, FBM4, FBM8, FBM_ELEMENTS, TIMEOUT, countsOnlyAtRestOnTheReferenceMac, fbmRows, releaseCalibration, unmetByTheOctaveRatio,
  unmetWithTheFactorRemoved, useReleaseDeepGpu, type Calibration,
} from './helpers.ts';

const fiveOf = (ns: number): number[] => [ns, ns, ns, ns, ns];

const WRITTEN_OUT_AS_THE_ISSUE_MEASURED: Calibration = {
  graphs: [
    { name: FBM2, estimate: null, charged: [0.023, 0.024, 0.023, 0.024, 0.024] },
    { name: FBM8, estimate: null, charged: fiveOf(0.280) },
  ],
};

const BASE_OCTAVE_NS = 4590 * 0.000002;
const BASE_LATER_OCTAVE_FACTOR = 3.6;
const PASS_NS = 0.01;
const factored = (octaves: number): number => PASS_NS + octaves * BASE_OCTAVE_NS * (octaves > 2 ? BASE_LATER_OCTAVE_FACTOR : 1);
const STILL_FACTORED_AND_FITTED: Calibration = {
  graphs: [
    { name: FBM2, estimate: factored(2), charged: fiveOf(factored(2)) },
    { name: FBM4, estimate: factored(4), charged: fiveOf(factored(4)) },
    { name: FBM8, estimate: factored(8), charged: fiveOf(factored(8)) },
    { name: FBM_ELEMENTS, estimate: factored(6), charged: fiveOf(factored(6)) },
  ],
};

describe('#5778 fbm@1 costs linearly in octaves on the charged reading, and the checker prices it so', () => {
  const bin = useReleaseDeepGpu();

  it(`${AC[1]} on the reference Mac at rest, under the GPU lease and in a release build, fixture.fbm8@1's charged reading is at most 1.5 × four times fixture.fbm2@1's`, async () => {
    const r = await releaseCalibration(bin());
    expect(unmetByTheOctaveRatio(r.run), `${fbmRows(r.run)} (record: ${r.recordFile})`).toEqual([]);
    countsOnlyAtRestOnTheReferenceMac(r, fbmRows(r.run));
  }, TIMEOUT);

  it(`${AC[1]} twin: fbm@1 written out octave by octave, charged as the issue measured it (fbm2 0.024, fbm8 0.280 ns a pixel), does not pass the octave-ratio check`, () => {
    expect(unmetByTheOctaveRatio(WRITTEN_OUT_AS_THE_ISSUE_MEASURED)).not.toEqual([]);
  });

  it(`${AC[3]} on the reference Mac at rest, the release calibration estimates fbm@1 linearly in octaves (no later-octave factor) and fixture.fbm4@1, fixture.fbm8@1 and fixture.fbm_elements@1 within 25% of the largest of their five charged 95th percentiles`, async () => {
    const r = await releaseCalibration(bin());
    expect(unmetWithTheFactorRemoved(r.run), `${fbmRows(r.run)} (record: ${r.recordFile})`).toEqual([]);
    countsOnlyAtRestOnTheReferenceMac(r, fbmRows(r.run));
  }, TIMEOUT);

  it(`${AC[3]} twin: estimates that still carry the base's later-octave factor fail the check even when every charge sits on its estimate`, () => {
    const unmet = unmetWithTheFactorRemoved(STILL_FACTORED_AND_FITTED);
    expect(unmet.filter((u) => u.startsWith('the estimates are not linear in octaves')), unmet.join('; ') || 'none').not.toEqual([]);
  });
});
