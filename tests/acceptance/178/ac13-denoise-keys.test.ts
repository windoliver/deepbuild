import { describe, expect, it } from 'vitest';
import { productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, finalOf, keysOf, none, runFinals, shown, sub, tracedOf, uniformHdr, useDir, useGpu, writeJson, type FinalReceipt,
  type Planted, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [192, 108];
const FRAMES = [0, 1];

function bothInOneStore(planted?: Planted): { plain: FinalReceipt; denoised: FinalReceipt } {
  const out = dir(); const env = uniformHdr(out); const store = sub(out, 'store');
  const doc = writeJson(out, 'product', productDoc(env.sha, SIZE));
  const call = (denoise: 'none' | 'oidn') => finalCall(doc, { path: { samples: 16, denoise }, size: SIZE, from: 0, frames: 2, store, assets: { [env.sha]: env.path } });
  const [plain] = runFinals(gpu(), out, [call('none')], planted);
  const [denoised] = runFinals(gpu(), out, [call('oidn')], planted);
  return { plain: finalOf(plain!, 'the undenoised final'), denoised: finalOf(denoised!, 'the denoised final') };
}
function cachedForDenoised(r: { plain: FinalReceipt; denoised: FinalReceipt }): string[] {
  const traced = tracedOf(r.denoised, 'the denoised final');
  return FRAMES.flatMap((n) => [
    ...(traced.includes(n) ? [] : [`frame ${n}: the denoised request traced nothing and was served from the store`]),
    ...(r.denoised.frameHashes[n] === r.plain.frameHashes[n] ? [`frame ${n}: the denoised request returned the cached undenoised frame ${r.plain.frameHashes[n]}`] : []),
  ]);
}

describe(`${AC[13]} denoise enters the frame's key`, () => {
  it(`${AC[13]} a final with denoise oidn and one without, at the same samples, are two keys, each receipt naming its denoise`, () => {
    const r = bothInOneStore();
    expect(r.plain.denoise, 'the undenoised receipt names denoise none').toBe('none');
    expect(r.denoised.denoise, `the denoised receipt names its denoiser: ${shown(r.denoised.denoise)}`).toMatchObject({ tool: expect.stringMatching(/^oidn@/), weights: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const plainKeys = keysOf(r.plain, 'the undenoised final'); const denoisedKeys = keysOf(r.denoised, 'the denoised final');
    expect(plainKeys.length, 'the undenoised final keys each frame').toBe(FRAMES.length);
    expect(denoisedKeys.length, 'the denoised final keys each frame').toBe(FRAMES.length);
    expect(denoisedKeys.filter((k) => plainKeys.includes(k)), 'no key is shared between the denoised and the undenoised final').toEqual([]);
  }, TIMEOUT);

  it(`${AC[13]} a cached undenoised frame is never returned for a denoised request`, () => {
    none(cachedForDenoised(bothInOneStore()), 'the denoised request after the undenoised one in one store');
  }, TIMEOUT);

  it(`${AC[13]} planted final_key_omits_denoise returns the cached undenoised frame and fails, naming the frame`, () => {
    failsNaming(cachedForDenoised(bothInOneStore('final_key_omits_denoise')), ['frame 0', 'frame 1'], 'a frame key that leaves denoise out');
  }, TIMEOUT);
});
