import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, countsOnlyAtRestOnTheReferenceMac, reading, releaseCalibrations, unmetByTheHalvedNoiseRun, unmetOnTheChargedReading, useReleaseDeepGpu, usesNoise } from './helpers.ts';

describe('#5196 the release calibration on the charged reading, with the op table re-weighted', () => {
  const bin = useReleaseDeepGpu();

  it(`${AC[1]} on the reference Mac at rest, under the GPU lease and in a release build, the release calibration passes on the charged reading: every shipped operator's and every fixture graph's estimate is within 25% of the largest of its five runs' charged 95th percentiles, and composed graphs ship`, async () => {
    const r = await releaseCalibrations(bin());
    expect(unmetOnTheChargedReading(r.whole, r.shipped), `${reading(r.whole)} (record: ${r.recordFile})`).toEqual([]);
    countsOnlyAtRestOnTheReferenceMac(r, reading(r.whole));
  }, TIMEOUT);

  it(`${AC[1]} twin: the release calibration under the planted op table with the noise octave weight halved does not pass the charged-reading check, which names a graph that uses noise outside the bound`, async () => {
    const r = await releaseCalibrations(bin());
    const unmet = unmetOnTheChargedReading(r.halved, r.shipped);
    expect(unmet.filter((finding) => usesNoise(r.halved, finding)), `the check's findings on the planted run: ${unmet.join('; ') || 'none'}`).not.toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} the planted op table with the noise octave weight halved (--planted noise_weight_halved) still fails the release calibration, holds composed graphs and names each graph that uses noise`, async () => {
    const r = await releaseCalibrations(bin());
    expect(unmetByTheHalvedNoiseRun(r.halved), `${reading(r.halved)} (record: ${r.recordFile})`).toEqual([]);
    countsOnlyAtRestOnTheReferenceMac(r, reading(r.halved));
  }, TIMEOUT);

  it(`${AC[2]} twin: a plant that leaves the noise octave weight whole, which runs as the unplanted calibration does, does not pass the halved-noise check`, async () => {
    const r = await releaseCalibrations(bin());
    expect(unmetByTheHalvedNoiseRun(r.whole), `the halved-noise check on the unplanted run: ${reading(r.whole)}`).not.toEqual([]);
  }, TIMEOUT);
});
