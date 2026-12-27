import { describe, it } from 'vitest';
import { ONE_SAMPLE, SIZE, brighterWaterline, drawing, postInPond } from './fixtures.ts';
import { AC, draw, none, requireMetal, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[4]} the waterline of a dark post that stands in dark water under a light sky`, () => {
  it(`${AC[4]} at one sample a pixel no pixel along the waterline is brighter than the post, its reflection and the water beside it`, () => {
    requireMetal();
    const [standing] = draw(gpu(), dir(), SIZE, [drawing(postInPond(), 'still', ONE_SAMPLE)]);
    none(brighterWaterline(standing!), 'the post in the pond');
  });
});
