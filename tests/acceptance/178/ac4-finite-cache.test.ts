import { describe, expect, it } from 'vitest';
import { productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, filesIn, finalCall, finalOf, framesOf, issuesOf, runFinals, shown, sub, tracedOf, uniformHdr, useDir, useGpu, writeJson, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [192, 108];

describe(`${AC[4]} frames.finite on a final, and a second export of the same final`, () => {
  it(`${AC[4]} planted nan_in_frame_12 fails frames.finite naming frame 12, and keeps no frame`, () => {
    const out = dir(); const env = uniformHdr(out); const store = sub(out, 'store');
    const doc = writeJson(out, 'product', productDoc(env.sha, SIZE));
    const [reply] = runFinals(gpu(), out, [finalCall(doc, { path: { samples: 16 }, size: SIZE, from: 10, frames: 5, store, assets: { [env.sha]: env.path } })], 'nan_in_frame_12');
    const issues = issuesOf(reply!, 'failed', 'a final with a NaN planted in frame 12');
    expect(issues.some((i) => i['check'] === 'frames.finite' && i['frame'] === 12), `frames.finite names frame 12: ${shown(issues, 2000)}`).toBe(true);
    expect(issues.filter((i) => i['check'] === 'frames.finite').map((i) => i['frame']), 'frames.finite names no other frame').toEqual([12]);
    expect(filesIn(store), 'a failed final keeps no frame in the store').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a second export of the same final is a cache hit that renders no frame and gives the same frames`, () => {
    const out = dir(); const env = uniformHdr(out); const store = sub(out, 'store');
    const doc = writeJson(out, 'product', productDoc(env.sha, SIZE));
    const call = finalCall(doc, { path: { samples: 16 }, size: SIZE, from: 10, frames: 3, store, assets: { [env.sha]: env.path } });
    const [first] = runFinals(gpu(), out, [call]);
    const firstReceipt = finalOf(first!, 'the first export');
    expect(tracedOf(firstReceipt, 'the first export'), 'the first export traces its three frames').toEqual([10, 11, 12]);
    const [second] = runFinals(gpu(), out, [call]);
    const secondReceipt = finalOf(second!, 'the second export');
    expect(tracedOf(secondReceipt, 'the second export'), 'the second export of the same final traces no frame').toEqual([]);
    expect(secondReceipt.frameHashes, 'the second export gives the first export\'s frames').toEqual(firstReceipt.frameHashes);
    expect(framesOf(second!, 'the second export').map((f) => f['final']), 'the second export writes the first export\'s pictures').toEqual(framesOf(first!, 'the first export').map((f) => f['final']));
  }, TIMEOUT);
});
