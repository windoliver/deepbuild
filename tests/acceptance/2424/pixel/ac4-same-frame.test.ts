import { describe, expect, it } from 'vitest';
import { PALETTE, TIMEOUT, deliver, distinctColors, drawArgs, drawingWorld, job, pixelHash, recorded1024, sha256, shaOf, show, snapOf, statusOf, stored } from '../../2373/pixel/helpers.ts';
import { AC } from './helpers.ts';

const EXPECTED_PIXELS = '877cb2c41cd9253bfbdb200d6ccba28449926f6348a004e6e82deaed22853c9d';
const RESULT_PIXELS = '06b71207bb33e55a8700dca72de08a10549a2c4f67d4413881817827ce76f8ba';
const FRAME_BEFORE = 'a34df9f8d11d84cc3ff0b8bd83945a02915dba15125bb0619d2c9fc5420ef3fe';
const PROMPT = 'a 64 px pixel-art map of rooms and props, top view';

describe(`${AC[4]} the recorded result of 16 px blocks snaps as before`, () => {
  it(`${AC[4]} the recorded 1,024 px result of 16 px blocks with edges 2 px soft snaps to the same 64 × 64 frame.0 as at the merge base, byte for byte (${FRAME_BEFORE})`, async () => {
    const fixture = recorded1024();
    expect([pixelHash(fixture.expected), pixelHash(fixture.result), distinctColors(fixture.result)], 'the fixture: the recorded 1,024 px result with 16 px blocks, 2 px soft edges and 300 distinct colors').toEqual([EXPECTED_PIXELS, RESULT_PIXELS, 300]);
    const w = await drawingWorld();
    deliver(w, { [PROMPT]: fixture.bytes });
    const r = await job(w, drawArgs(PROMPT, [64, 64], 16, PALETTE));
    const found: string[] = [];
    if (statusOf(r) !== 'done') found.push(`the recorded result isn't snapped: it ended ${statusOf(r)}: ${r.text.slice(0, 1200)}`);
    else {
      const sha = shaOf(r, 'frame.0');
      const bytes = stored(w, sha);
      if (sha !== FRAME_BEFORE) found.push(`frame.0 is ${sha || 'missing'}, not the merge base's ${FRAME_BEFORE}: ${show(r.value['outputs'], 600)}`);
      if (!bytes) found.push(`frame.0 ${sha} isn't in the evidence store`);
      else if (sha256(bytes) !== FRAME_BEFORE) found.push(`the stored frame.0 hashes to ${sha256(bytes)}, not the merge base's ${FRAME_BEFORE}`);
      console.log(`${AC[4]}: frame.0 ${sha}, made_by.snap ${show(snapOf(r))}`);
    }
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT); // deadline: a hung hub or job fails the test instead of holding the lane
});
