import { describe, it } from 'vitest';
import { CAP_MS, CLASS, TAG, TIMEOUT, firstRowFailures, frameCostRead, hazeDoc, none, overClassFailures, plantedPassOf, savesFailures, useBin, useFolders } from './helpers.ts';

const show = useBin('deep-show');
const folders = useFolders();

describe(`${TAG} frame_cost ranks first the pass that puts a frame over its class`, () => {
  it(`${TAG} on a 1920 × 1080 scene over the ${CLASS} class tightened to ${CAP_MS} ms only because one particles pass draws eight full-frame puffs, the read's first row is that pass and its saves_ms is within 25% of the frame's measured drop once the puffs are removed`, () => {
    const withPuffs = frameCostRead(show(), folders(), hazeDoc(true), 'the speck behind eight full-frame puffs');
    const without = frameCostRead(show(), folders(), hazeDoc(false), 'the speck alone');
    const pass = plantedPassOf(withPuffs, without);
    none(overClassFailures(withPuffs, without), 'the frame is over its class with the puffs and within it without them');
    none([...firstRowFailures(withPuffs, pass), ...savesFailures(withPuffs, without, pass)], 'the read of the speck behind eight full-frame puffs');
  }, TIMEOUT);
});
