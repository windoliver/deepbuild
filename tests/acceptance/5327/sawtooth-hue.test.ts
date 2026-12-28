import { describe, expect, it } from 'vitest';
import { AC, MIN_PLATE_PIXELS, TIMEOUT, drawnFrame, hueCounts, sawtoothPlateDoc, useShow } from './helpers.ts';

const bin = useShow();

describe(`${AC} a steep sawtooth terrain plate draws in its material's hue alone`, () => {
  it(`${AC} the expression-only plate@1 with a steep sawtooth height, drawn by deep-show run's eval with pixels at t 0, has no pixel outside the material's hue`, () => {
    const counts = hueCounts(drawnFrame(bin(), sawtoothPlateDoc()));
    expect(counts.inHue, `the plate is drawn: pixels in the material's hue, of ${counts.total}`).toBeGreaterThanOrEqual(MIN_PLATE_PIXELS);
    expect(counts.outside, `pixels outside the material's hue, by hue ${JSON.stringify(counts.byHue)}; the first: ${counts.first.join('; ')}`).toBe(0);
  }, TIMEOUT);
});
