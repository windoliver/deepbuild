import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, none, proof } from './helpers.ts';
import { judgeEdit } from './judges.ts';

describe(`${AC[15]} a texture edit keeps every texel outside its region, dilated by the padding, byte for byte, and its pick shows the region beside the result`, () => {
  it(`${AC[15]} editing the head's faces leaves every texel outside the dilated region as the source's, and the pick's pictures are the region then the map`, async () => {
    const failures = await judgeEdit();
    proof('ac15-right.json', failures);
    none(failures, 'the texture edit');
  }, TIMEOUT);

  it(`${AC[15]} the planted gen-whole-map keeps the provider's whole regenerated map`, async () => {
    const failures = await judgeEdit('gen-whole-map');
    proof('ac15-planted.json', failures);
    failsNaming(failures, /^\d+ texels outside the region's UV charts/, 'gen-whole-map');
  }, TIMEOUT);
});
