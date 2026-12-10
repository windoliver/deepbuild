import { describe, it } from 'vitest';
import { AC, TIMEOUT, baseShow, none, sdrDifferences, sdrReading, useBinary, useTemp } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('3967-ac3');

describe(`${AC[3]} an SDR bt709 export of the ramp is the merge base's`, () => {
  it(`${AC[3]} the ramp's bt709 HEVC export has the merge base's frame hashes, ffmpeg-decoded frames and ffprobe tags`, () => {
    const dir = temp();
    const now = sdrReading(deepShow(), dir, 'current');
    const base = sdrReading(baseShow(), dir, 'base');
    none(sdrDifferences(now, base), 'the bt709 export against the merge base');
  }, TIMEOUT);
});
