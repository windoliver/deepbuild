import { expect, test } from 'vitest';
import { LAMP_IN_THE_FRAME, TIMEOUT, drawLampThroughStereographicLens, useDir, useGpu, type Drawn } from './helpers.ts';
import { notADisk, notCentredAt, shapeOf } from './shape.ts';

const BLOOM_PASS = 'effects.glow';
const TWIN_STRETCH = 1.41;
const TWIN_STRETCH_TOLERANCE = 0.05;
const gpu = useGpu();
const dir = useDir();

function problemsOf({ lamp, bloom, passesBloomAdds }: Drawn): string[] {
  expect(passesBloomAdds, "the passes that the look's bloom adds to the frame").toEqual([BLOOM_PASS]);
  return [...notCentredAt(shapeOf(lamp), LAMP_IN_THE_FRAME, 'the light itself, 45° off the axis,'), ...notADisk(shapeOf(bloom), BLOOM_PASS)];
}

test('AC3 #2757.2c8609a6: a point light 45° off the axis of a 96° stereographic lens blooms into a disk whose two axes agree within 2%', () => {
  const problems = problemsOf(drawLampThroughStereographicLens(gpu(), dir()));
  expect(problems, problems.join('\n')).toEqual([]);
}, TIMEOUT);

test('AC3 #2757.2c8609a6: a planted pass order that blooms the flat view before the resample draws the bloom 1.41 times as long across its spoke as along it and fails, naming the pass', () => {
  const drawn = drawLampThroughStereographicLens(gpu(), dir(), 'lens_blooms_flat_view');
  const problems = problemsOf(drawn);
  expect(problems, `the check's one finding names ${BLOOM_PASS}: ${problems.join('\n')}`).toEqual([expect.stringContaining(`the pass ${BLOOM_PASS} blooms the light`)]);
  expect(Math.abs(shapeOf(drawn.bloom).acrossOverAlong - TWIN_STRETCH), problems.join('\n')).toBeLessThanOrEqual(TWIN_STRETCH_TOLERANCE);
}, TIMEOUT);
