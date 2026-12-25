import { describe, expect, it } from 'vitest';
import { productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, arr, finalCall, finalReceipt, frameAt, framesOf, none, runFinals, sub, tileMapsOf, uniformHdr, useDir, useGpu, writeJson, type PathFields, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [160, 96];
const PATH: PathFields = { samples: 512, stop: { noise: 0.02 } };

function frame15(name: string, path: PathFields, from: number, frames: number): Record<string, string> {
  const out = sub(dir(), name); const env = uniformHdr(out); const at = 15 - from; const what = `frame 15 of ${name}`;
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'product', productDoc(env.sha, SIZE, true)), { path, size: SIZE, from, frames, assets: [env] })]);
  const drawn = frameAt(framesOf(reply!, what), 15, what); const receipt = finalReceipt(reply!, what); const maps = tileMapsOf(out, reply!, at, SIZE, what);
  expect(Math.min(...maps.samples), `${what}: tiles stop at different checkpoints`).toBeLessThan(Math.max(...maps.samples));
  return { linear: String(drawn['linear']), final: String(drawn['final']), 'receipt hash': String(arr(receipt['frame_hashes'], `${what}: frame_hashes`)[at]), 'samples map': maps.samples.join(' ') };
}
const differences = (a: Record<string, string>, b: Record<string, string>): string[] => Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => `frame 15's ${k} differs: ${a[k]} against ${b[k]}`);

describe(`${AC[4]} a stopped final depends on its own frame alone`, () => {
  it(`${AC[4]} frame 15 rendered alone equals frame 15 of frames 12 to 17`, () => {
    none(differences(frame15('the sequence', PATH, 12, 6), frame15('the lone render', PATH, 15, 1)), 'frame 15 in sequence and alone');
  }, TIMEOUT);

  it(`${AC[4]} batches of 16 and of 64 samples give one hash`, () => {
    none(differences(frame15('batches of 16', { ...PATH, batch: 16 }, 15, 1), frame15('batches of 64', { ...PATH, batch: 64 }, 15, 1)), 'frame 15 in batches of 16 and of 64');
  }, TIMEOUT);
});
