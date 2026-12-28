import { describe, expect, it } from 'vitest';
import { AC, PLANTED, SKY, TIMEOUT, exportSky, flatHdrVideo, pqSkyFailures, useBinary, useTemp } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('5255-ac3');

describe(`${AC[3]} the planted backdrop that uploads the PQ frame as 8-bit sRGB fails criterion 1`, () => {
  it(`${AC[3]} planted ${PLANTED}: the bt2020_pq export of the flat 1,000 cd/m² sky fails criterion 1, naming the sky`, () => {
    const dir = temp();
    const e = exportSky(deepShow(), dir, flatHdrVideo(dir, 'pq'), 'pq-planted', { codec: 'hevc', color: 'bt2020_pq', bit_depth: 10 }, PLANTED);
    const failures = pqSkyFailures(e);
    expect(failures.some((f) => f.includes(`sky \`${SKY}\``)), `criterion 1 fails on the planted export, naming the sky; failures: ${failures.join(' | ') || 'none'}`).toBe(true);
  }, TIMEOUT);
});
