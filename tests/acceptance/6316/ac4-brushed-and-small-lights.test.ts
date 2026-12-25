import { describe, it } from 'vitest';
import { TIMEOUT, none, useDir, useGpu } from '../2773/helpers.ts';
import { EVERY_PART, FOUR_LAMPS, SUN_POINT_AND_SPOT, closeOnTheHighlightOfASmoothCoat, wholeBall } from './fixtures.ts';
import { AC, channelsApart, meansApart, readBothFrames } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[4]} brushed steel under the four lamps, and every part under a sun, a point light and a spot`, () => {
  it(`${AC[4]} brushed steel's mean is within 6% of a final's under each lamp, and every part's mean within 5% in each channel under each small light`, () => {
    const out = dir();
    const brushed = FOUR_LAMPS.map((lamp) => wholeBall(out, 'brushed steel', lamp));
    const everyPart = EVERY_PART.flatMap((part) => SUN_POINT_AND_SPOT.map((light) => closeOnTheHighlightOfASmoothCoat(out, part, light)));
    const readings = readBothFrames(gpu(), out, [...brushed, ...everyPart]);
    none([...meansApart(0.06, readings.slice(0, brushed.length)), ...channelsApart(0.05, readings.slice(brushed.length))], 'the real-time frames beside their finals');
  }, TIMEOUT);
});
