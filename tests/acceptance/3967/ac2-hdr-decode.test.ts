import { describe, it } from 'vitest';
import { AC, TIMEOUT, decodeLinear, hdrVideo, highlightFailures, none, useBinary, useTemp } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('3967-ac2');

describe(`${AC[2]} a 10-bit PQ or HLG video decoded scene-linear keeps its highlights above paper white`, () => {
  it(`${AC[2]} the 10-bit PQ video's 1,000 cd/m² band decodes as rgba32f above 1.0 in R, G and B`, () => {
    const dir = temp();
    none(highlightFailures(decodeLinear(deepShow(), dir, hdrVideo(dir, 'pq'), 'pq'), 'pq'), 'the PQ video decoded scene-linear');
  }, TIMEOUT);

  it(`${AC[2]} the 10-bit HLG video's 1,000 cd/m² band decodes as rgba32f above 1.0 in R, G and B`, () => {
    const dir = temp();
    none(highlightFailures(decodeLinear(deepShow(), dir, hdrVideo(dir, 'hlg'), 'hlg'), 'hlg'), 'the HLG video decoded scene-linear');
  }, TIMEOUT);
});
