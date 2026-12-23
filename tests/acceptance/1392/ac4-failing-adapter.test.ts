import { describe, expect, it } from 'vitest';
import { AC, TILE, TIMEOUT, finalOf, framesOf, renderFinal, shown, stoppedAt, useDir, type JsonObject, type Planted, type Size, type TestAdapter } from './helpers.ts';
import { judgeSubmission, settle } from './judges.ts';

const dir = useDir();
const FOUR_TILES: Size = [2 * TILE[0], 2 * TILE[1]];
const FIRST = 7;
const KILLS_OVER_420_MS: TestAdapter = {
  name: 'Test GPU that kills a submission over 420 ms', type: 'integrated_gpu', vendor: 4203, device: 0, driver: 'Metal', memory: 34_359_738_368,
  features: ['texture_compression_bc', 'timestamps', 'depth_clip_control', 'ray_query'], ray_class: 'hardware', submission_limit_ms: 420, ns_per_path: 100,
};

function finalOnIt(planted?: Planted): JsonObject {
  return renderFinal(dir(), { size: FOUR_TILES, path: { samples: 8, batch: 2 }, from: FIRST, frames: 2, adapter: KILLS_OVER_420_MS, ...(planted ? { planted } : {}) }).reply;
}

describe(`${AC[4]} an adapter that fails any submission over the limit`, () => {
  it(`${AC[4]} the tiled final completes on it, every submission under the limit`, () => {
    const reply = finalOnIt();
    expect(framesOf(reply, 'the tiled final').map((f) => f['frame']), 'both frames are rendered').toEqual([FIRST, FIRST + 1]);
    const final = finalOf(reply, 'the tiled final');
    expect(final['tile'], 'a 2,048² final is traced in tiles of 1,024²').toEqual(TILE);
    settle(judgeSubmission(final['longest_submission_ms'], KILLS_OVER_420_MS.submission_limit_ms));
  }, TIMEOUT);

  it(`${AC[4]} planted final_untiled is killed on it, naming the frame`, () => {
    const reply = finalOnIt('final_untiled');
    expect(stoppedAt(reply).map((issue) => issue['frame']), `the untiled final stops with an issue naming frame ${FIRST}: ${shown(reply)}`).toEqual([FIRST]);
  }, TIMEOUT);
});
