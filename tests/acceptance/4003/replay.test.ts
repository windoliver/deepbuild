import { describe, expect, it } from 'vitest';
import { AC, SMALL_DOORWAY, TIMEOUT, failsNaming, none, useRenders, type Planted } from './helpers.ts';

const render = useRenders();
const FRAME_1 = { samples: 128, guided: true, frame: 1 };

function frame1TwiceAloneAndAfterFrame0(planted?: Planted): string[] {
  const run: { planted?: Planted } = planted ? { planted } : {};
  const alone = render(SMALL_DOORWAY, { ...FRAME_1, ...run }).hash; const inSequence = render(SMALL_DOORWAY, { ...FRAME_1, ...run, first: 0 }).hash;
  return alone === inSequence ? [] : [`frame 1's canonical frame hash differs between two renders: ${alone} alone, ${inSequence} after frame 0`];
}

describe(`${AC[3]} a guided frame replays`, () => {
  it(`${AC[3]} a 128-sample guided frame rendered twice, alone and after frame 0, gives one canonical frame hash, and not the unguided frame's`, () => {
    none(frame1TwiceAloneAndAfterFrame0(), 'frame 1 rendered twice');
    expect(render(SMALL_DOORWAY, FRAME_1).hash, 'the frame that replays is a guided one').not.toBe(render(SMALL_DOORWAY, { ...FRAME_1, guided: false }).hash);
  }, TIMEOUT);

  it(`${AC[3]} planted tree_kept_from_previous_frame gives the frame two canonical frame hashes`, () => {
    failsNaming(frame1TwiceAloneAndAfterFrame0('tree_kept_from_previous_frame'), ['canonical frame hash'], "a sampler guided by frame 0's training too");
  }, TIMEOUT);
});
