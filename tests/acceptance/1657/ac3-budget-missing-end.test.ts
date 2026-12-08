import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, budgetFrames, frameRow, passName, plantedFramesNotInconclusive, requireMetal, show, threePassPayload, useBin, useTemp, type PlantedEnd } from './helpers.ts';

const SMALL_PASSES = { nsPerElement: 1, elements: 1 << 16, passMs: 0.065 };
const ENDS: PlantedEnd[] = [
  { run: 1, frame: 3, pass: passName('c1'), end: 'at_begin' },
  { run: 2, frame: 5, pass: passName('c2'), end: 'before_begin' },
];

describe(`${AC[3]} an end at or before its begin is a missing reading`, () => {
  const bin = useBin('deep-gpu');
  const temp = useTemp();

  it(`${AC[3]} a planted end at or before its begin makes that frame's budget reading INCONCLUSIVE, naming the pass`, () => {
    requireMetal();
    const out = temp();
    const rows = budgetFrames(bin(), out, threePassPayload(bin(), out, SMALL_PASSES), ENDS);
    expect(plantedFramesNotInconclusive(rows, ENDS)).toEqual([]);
    const unplanted = frameRow(rows, 1, 4);
    expect(typeof unplanted?.['gpu_ms'] === 'number' && unplanted['gpu_ms'] > 0, `run 1 frame 4, with nothing planted, reads a GPU time: ${show(unplanted)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[3]} a reader that saturates a planted end to 0 passes that frame's budget and fails`, () => {
    requireMetal();
    const out = temp();
    const rows = budgetFrames(bin(), out, threePassPayload(bin(), out, SMALL_PASSES), ENDS, 'reader_saturates_to_zero');
    const planted = frameRow(rows, ENDS[0]!.run, ENDS[0]!.frame);
    expect(typeof planted?.['gpu_ms'], `the saturating reader gives the planted frame a GPU time: ${show(planted)}`).toBe('number');
    expect(plantedFramesNotInconclusive(rows, ENDS).length, 'the saturating reader fails the criterion').toBeGreaterThan(0);
  }, TIMEOUT);
});
