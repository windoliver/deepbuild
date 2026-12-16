import { describe, expect, it } from 'vitest';
import {
  AC2, BLOOM_AT_SCALE_ONE, EXPOSURE_DOUBLES, TIMEOUT, changesFromTheMergeBase, mergeBase, onTheMergeBasesMachine, readingOf,
  useDeepGpu, useOut,
} from './helpers.ts';

const deepGpu = useDeepGpu();
const out = useOut();

describe(`${AC2} the full lane's relations keep their results and the frames the app shows keep their pixel hashes`, () => {
  it(`${AC2} every relation of the full lane but light-level reads the merge base's result, surface-back passes where the lane holds it, and every frame shown without bloom or with bloom at exposure scale 1 has the merge base's pixel hash`, () => {
    const now = readingOf(deepGpu(), out());
    console.log(`${AC2} reading: ${JSON.stringify(now)}`);
    const base = mergeBase();
    onTheMergeBasesMachine(now, base);
    const changes = changesFromTheMergeBase(now, base);
    expect(changes, `what moved from the merge base ${base.base}:\n  ${changes.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} planted twins: exposure_after_tone_map breaks exposure-doubles and the hashes of frames without bloom, and bloom_without_karis breaks the hash of the bloom frame at exposure scale 1`, () => {
    const base = mergeBase();
    const late = readingOf(deepGpu(), out(), 'exposure_after_tone_map');
    onTheMergeBasesMachine(late, base);
    const lateChanges = changesFromTheMergeBase(late, base);
    console.log(`${AC2} under exposure_after_tone_map:\n  ${lateChanges.join('\n  ')}`);
    expect(lateChanges.some((c) => c.startsWith(`${EXPOSURE_DOUBLES}: the full lane reads FAIL`)), 'exposure_after_tone_map: exposure-doubles no longer passes').toBe(true);
    expect(lateChanges.some((c) => c.startsWith('exposure-doubles:base: pixel hash')), 'exposure_after_tone_map: the exposure fixture shown without bloom takes a new hash').toBe(true);

    const flat = readingOf(deepGpu(), out(), 'bloom_without_karis');
    onTheMergeBasesMachine(flat, base);
    const flatChanges = changesFromTheMergeBase(flat, base);
    console.log(`${AC2} under bloom_without_karis:\n  ${flatChanges.join('\n  ')}`);
    expect(flatChanges.some((c) => c.startsWith(`${BLOOM_AT_SCALE_ONE}: pixel hash`)), 'bloom_without_karis: the bloom frame at exposure scale 1 takes a new hash').toBe(true);
  }, TIMEOUT);
});
