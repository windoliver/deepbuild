import { describe, expect, it } from 'vitest';
import { WALK } from './fixtures.ts';
import { AC, TIMEOUT, importSprite, jsonOutput, namedIn, none, orderProblems, playOf, playsProblems } from './helpers.ts';

const ID = AC[1];
const WANT = {
  ahead: { frames: [0, 1, 2, 3], durations: WALK.durations },
  back: { frames: [3, 2, 1, 0], durations: WALK.durations },
  sway: { frames: [0, 1, 2, 3, 2, 1], durations: WALK.durations },
};
const LOOPS = { ahead: { loop: true, ms: 700 }, back: { loop: true, ms: 700 }, sway: { loop: true, ms: 1050 } };

describe(`${ID} a tag's direction orders its clip`, () => {
  it(`${ID} the walk's tags ahead (forward), back (reverse) and sway (ping-pong) over frames 1 to 4 import to clips 1 2 3 4, 4 3 2 1 and 1 2 3 4 3 2, each frame with the file's own duration, and each loops`, () => {
    expect(WALK.durations, 'the fixture: four frames of their own durations').toEqual([100, 150, 200, 250]);
    const ran = importSprite(WALK, 'file');
    none(orderProblems(jsonOutput(ran, 'clips'), WANT), 'each clip plays the frames in its tag\'s direction for the file\'s durations');
    none(playsProblems(jsonOutput(ran, 'plays'), LOOPS), 'each clip with no repeat count loops, its length one run of its frames');
  }, TIMEOUT);

  it(`${ID} planted ignores_direction plays the reverse tag back forward, 1 2 3 4, and the check fails naming back`, () => {
    const planted = importSprite(WALK, 'file', 'ignores_direction');
    const clips = jsonOutput(planted, 'clips');
    expect(playOf(clips, 'back'), 'the planted importer plays back forward').toEqual({ frames: [0, 1, 2, 3], ms: [100, 150, 200, 250] });
    namedIn(orderProblems(clips, WANT), [/^clip back\b/, /plays frames 1 2 3 4\b/, /plays 4 3 2 1\b/], 'the order check on planted ignores_direction');
    none(orderProblems(jsonOutput(importSprite(WALK, 'file'), 'clips'), WANT), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
