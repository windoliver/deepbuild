import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, answered, arr, finalCall, num, obj, requireMetal, runWithRays, sub, useDir, useGpu, type JsonObject, type Shot } from './helpers.ts';
import { PLUME, sparsePlume, withoutPlume } from './plume.ts';
import { BRICK_HALF_BYTES } from './sparse.ts';

const gpu = useGpu();
const dir = useDir();
const N = 512;
const FRAMES = 2;
const DENSE_HALF_BYTES = N ** 3 * 2;

function traced(name: string, shot: Shot): { hashes: string[]; final: JsonObject } {
  const out = sub(dir(), name);
  const [reply] = runWithRays(gpu(), out, [finalCall({ ...shot, frames: FRAMES, samples: 64, bounces: 4, store: sub(out, 'store') })]);
  const final = obj(obj(answered(reply!, name)['receipt'], `${name}: the receipt`)['final'], `${name}: receipt.final`);
  const hashes = arr(final['frame_hashes'], `${name}: receipt.final.frame_hashes`).map(String);
  expect(hashes.length, `${name}: one hash a frame`).toBe(FRAMES);
  for (const hash of hashes) expect(hash, `${name}: a frame hash`).toMatch(/^[0-9a-f]{64}$/);
  return { hashes, final };
}

describe(`${AC[2]} a 512^3 sparse plume in a path-traced final`, () => {
  it(`${AC[2]} two runs give the same frame hashes, and the tracer holds the plume in at most a fifth of a dense 512^3 half-float texture`, () => {
    requireMetal();
    const { shot, bricks } = sparsePlume(dir(), N);
    const first = traced('first run', shot); const second = traced('second run', shot); const bare = traced('without the plume', withoutPlume(dir()));
    expect(second.hashes, 'the second run repeats the first').toEqual(first.hashes);
    first.hashes.forEach((hash, n) => expect(hash, `frame ${n} shows the plume`).not.toBe(bare.hashes[n]));
    const media = obj(first.final['media'], 'receipt.final.media');
    const bytes = num(obj(media[PLUME], `receipt.final.media.${PLUME}`)['bytes'], `receipt.final.media.${PLUME}.bytes`);
    console.log(`${AC[2]} ${bytes} bytes for ${bricks} bricks against ${DENSE_HALF_BYTES} dense`);
    expect(bytes, `the ${bricks} occupied bricks' half floats are held`).toBeGreaterThanOrEqual(bricks * BRICK_HALF_BYTES);
    expect(bytes * 5, 'five times what the plume takes fits in the dense texture').toBeLessThanOrEqual(DENSE_HALF_BYTES);
  }, TIMEOUT);
});
