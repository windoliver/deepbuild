import { describe, expect, it } from 'vitest';
import { WALK } from './fixtures.ts';
import { AC, TIMEOUT, importSprite, jsonOutput, namedIn, none, orderProblems, playOf, playsProblems } from './helpers.ts';

const ID = AC[2];
const SEVEN = [0, 1, 2, 1, 0, 1, 2];
const WANT = { bounce: { frames: SEVEN, durations: WALK.durations } };

describe(`${ID} a tag's repeat count ends its clip`, () => {
  it(`${ID} the three-frame ping-pong tag bounce with repeat 3 plays 1 2 3 2 1 2 3 and ends, its length 1,050 ms, the sum of those seven durations`, () => {
    expect(WALK.tags.find((t) => t.name === 'bounce'), 'the fixture: bounce is a ping-pong tag over frames 1 to 3 with repeat 3').toEqual({ name: 'bounce', from: 0, to: 2, direction: 'pingpong', repeat: 3 });
    const ran = importSprite(WALK, 'file');
    none(orderProblems(jsonOutput(ran, 'clips'), WANT), 'bounce plays 1 2 3 2 1 2 3 for the file\'s durations');
    none(playsProblems(jsonOutput(ran, 'plays'), { bounce: { loop: false, ms: 100 + 150 + 200 + 150 + 100 + 150 + 200 } }), 'bounce ends after its three passes, its length 1,050 ms');
  }, TIMEOUT);

  it(`${ID} planted ping_pong_pass_is_round_trip plays bounce for 13 frames, and the check fails naming bounce, 13 and 7`, () => {
    const planted = importSprite(WALK, 'file', 'ping_pong_pass_is_round_trip');
    const clips = jsonOutput(planted, 'clips');
    const play = playOf(clips, 'bounce');
    expect(typeof play === 'string' ? play : play.frames, 'the planted importer plays bounce forward and back three times').toEqual([0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0]);
    namedIn(orderProblems(clips, WANT), [/^clip bounce\b/, /\(13 frames, 1900 ms\)/, /\(7 frames, 1050 ms\)/], 'the order check on planted ping_pong_pass_is_round_trip');
    none(orderProblems(jsonOutput(importSprite(WALK, 'file'), 'clips'), WANT), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
