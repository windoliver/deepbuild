import { describe, expect, it } from 'vitest';
import {
  AC2, HALVED, TEST_TIMEOUT, TWO_OR_MORE_OCTAVES, calibrationOf, calibrationsUnderOneGpuLease, countsOnlyAtRestOnTheReferenceMac, reading,
  unmetByTheHalvedNoiseRun, unreadOfTheSix, useReleaseDeepGpu,
} from './helpers.ts';

describe('#5196 the planted op table with the noise octave weight halved still fails the release calibration', () => {
  const bin = useReleaseDeepGpu();

  it(`${AC2} on the reference Mac at rest, under the GPU lease and in a release build, the release calibration under the planted op table with the noise octave weight halved (--planted ${HALVED}) still fails, holding composed graphs, and names each graph that uses two or more noise octaves: ${TWO_OR_MORE_OCTAVES.join(', ')}`, async () => {
    const r = await calibrationsUnderOneGpuLease(bin());
    const halved = calibrationOf(r.halved, HALVED);
    expect(unmetByTheHalvedNoiseRun(halved), `${reading(halved)} (record: ${r.recordFile})`).toEqual([]);
    countsOnlyAtRestOnTheReferenceMac(r, reading(halved));
  }, TEST_TIMEOUT);

  it(`${AC2} (wrong program): a plant that leaves the noise octave weight whole, which runs as the release calibration with no plant does, fails the halved-noise check`, async () => {
    const r = await calibrationsUnderOneGpuLease(bin());
    const whole = calibrationOf(r.whole, '');
    expect(unreadOfTheSix(whole), `the run with the noise octave weight whole reads an estimate and charged p95s for each of the six graphs: ${reading(whole)}`).toEqual([]);
    expect(unmetByTheHalvedNoiseRun(whole), `the halved-noise check passes a run with the noise octave weight whole: ${reading(whole)} (record: ${r.recordFile})`).not.toEqual([]);
  }, TEST_TIMEOUT);
});
