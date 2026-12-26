import { describe, it } from 'vitest';
import { AC, TIMEOUT, exportSky, exrSkyFailures, flatHdrVideo, none, pqSkyFailures, useBinary, useTemp } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('5255-ac1');

describe(`${AC[1]} a sky whose background is a 10-bit PQ video of a flat 1,000 cd/m² field`, () => {
  it(`${AC[1]} the bt2020_pq export holds the sky's pixels within ±2 10-bit codes of ST 2084's 723 for 1,000 cd/m², read by ffmpeg`, () => {
    const dir = temp();
    const e = exportSky(deepShow(), dir, flatHdrVideo(dir, 'pq'), 'pq', { codec: 'hevc', color: 'bt2020_pq', bit_depth: 10 });
    none(pqSkyFailures(e), 'the sky scene as bt2020_pq');
  }, TIMEOUT);

  it(`${AC[1]} the exr export reads the sky's pixels at 1000 ÷ 203 ±1% in R, G and B, read by OpenEXR`, () => {
    const dir = temp();
    const e = exportSky(deepShow(), dir, flatHdrVideo(dir, 'pq'), 'exr', { codec: 'exr' });
    none(exrSkyFailures(e, dir), 'the sky scene as exr');
  }, TIMEOUT);
});
