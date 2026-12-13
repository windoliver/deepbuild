import { describe, expect, it } from 'vitest';

import { ac, differingPixels, drawFrames, failsNaming, movingDoc, none, seededFrames, seekAgainstPlay, sub, TIMEOUT, useBins, useDir, writeJson } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const SEEDED = seededFrames(1562, 20, 8, 239);

describe(`${ac(1)} frame 40 of a thin box beside a moving box, sought and played, under basis physical`, () => {
  it(`${ac(1)} frame 40 sought in a fresh process has the pixel hash of frames 0 to 40 played`, () => {
    none(seekAgainstPlay(bins.bin('deep-gpu'), dir(), [40]), 'frame 40, seek against play');
  }, TIMEOUT);

  it(`${ac(1)} the thin box shows through its coplanar top at frame 0, where the moving box touches the base, and the moving box moves between frames 0 and 40`, () => {
    const bin = bins.bin('deep-gpu');
    const withSlab = writeJson(dir(), 'moving.json', movingDoc());
    const without = writeJson(dir(), 'bare.json', movingDoc(false));
    const played = drawFrames(bin, sub(dir(), 'play'), withSlab, 0, 41, [0, 40]);
    const bare = drawFrames(bin, sub(dir(), 'bare'), without, 0, 1, [0]);
    const first = played.get(0)!;
    const firstBare = bare.get(0)!;
    expect(first.hash, 'frames 0 and 40 differ, so the box moves').not.toBe(played.get(40)!.hash);
    expect(first.hash, `frame 0 differs without the thin box (${differingPixels(first.image, firstBare.image)} px), so the thin box draws in the play`).not.toBe(firstBare.hash);
  }, TIMEOUT);

  it(`${ac(1)} the planted ties_rank_on_set_change (ranks kept from the first frame drawn) fails at frame 40`, () => {
    failsNaming(seekAgainstPlay(bins.bin('deep-gpu'), dir(), [40], 'ties_rank_on_set_change'), [/^frame 40: .* differ at [1-9]\d* px$/], 'ties_rank_on_set_change at frame 40');
  }, TIMEOUT);
});

describe(`${ac(3)} 20 seeded times of a thin box beside a moving box, sought and played, under basis physical`, () => {
  it(`${ac(3)} each of 20 seeded frames (seed 1562, frames 8 to 239 at 60 fps) sought in a fresh process has its played pixel hash`, () => {
    expect(SEEDED.length, 'twenty distinct seeded frames').toBe(20);
    none(seekAgainstPlay(bins.bin('deep-gpu'), dir(), SEEDED), `seek against play at frames ${SEEDED.join(', ')}`);
  }, TIMEOUT);

  it(`${ac(3)} the planted ties_rank_on_set_change fails, naming the frame and the pixel count`, () => {
    failsNaming(seekAgainstPlay(bins.bin('deep-gpu'), dir(), SEEDED, 'ties_rank_on_set_change'), [/^frame \d+: .* differ at [1-9]\d* px$/], 'ties_rank_on_set_change at the seeded frames');
  }, TIMEOUT);
});
