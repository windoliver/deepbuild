import { describe, expect, it } from 'vitest';
import { productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, finalOf, framesOf, hashesByFrame, none, runFinals, shown, sub, tracedOf, uniformHdr, useDir, useGpu, writeJson,
  type Planted, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [192, 108];
let runs = 0;

interface Denoised { hashes: Map<number, string>; pictures: Map<number, string>; traced: number[] }
function denoised(from: number, frames: number, planted?: Planted): Denoised {
  const run = sub(dir(), `run-${++runs}`); const env = uniformHdr(run);
  const doc = writeJson(run, 'product', productDoc(env.sha, SIZE));
  const [reply] = runFinals(gpu(), run, [finalCall(doc, { path: { samples: 64, denoise: 'oidn' }, size: SIZE, from, frames, store: sub(run, 'store'), assets: { [env.sha]: env.path } })], planted);
  const receipt = finalOf(reply!, `frames ${from} to ${from + frames - 1}, denoised`);
  expect(receipt.denoise, `the receipt names the denoiser: ${shown(receipt.denoise)}`).toMatchObject({ tool: expect.stringMatching(/^oidn@/), weights: expect.stringMatching(/^[0-9a-f]{64}$/) });
  return {
    hashes: hashesByFrame(receipt, from),
    pictures: new Map(framesOf(reply!, 'the denoised final').map((f) => [Number(f['frame']), String(f['linear'])])),
    traced: tracedOf(receipt, `frames ${from} to ${from + frames - 1}, denoised`),
  };
}
function sameFrames(a: Denoised, b: Denoised, frames: number[], what: string): string[] {
  return frames.flatMap((n) => [
    ...(a.hashes.get(n) === b.hashes.get(n) ? [] : [`frame ${n}: ${what}: frame hash ${a.hashes.get(n)} against ${b.hashes.get(n)}`]),
    ...(a.pictures.get(n) === b.pictures.get(n) ? [] : [`frame ${n}: ${what}: linear target ${a.pictures.get(n)} against ${b.pictures.get(n)}`]),
  ]);
}
function aloneFailures(planted?: Planted): string[] {
  const sequence = denoised(10, 11, planted);
  const alone = denoised(15, 1, planted);
  const failures = sameFrames(sequence, alone, [15], 'frame 15 alone against frame 15 of the sequence');
  if (JSON.stringify(alone.traced) !== '[15]') failures.push(`frame 15 alone traced frames ${shown(alone.traced)}, not frame 15 alone`);
  return failures;
}

describe(`${AC[11]} a denoised final replays byte for byte, each frame from its own light`, () => {
  it(`${AC[11]} frames 10 to 20 at 64 samples with denoise oidn, rendered twice into empty stores, are byte-identical`, () => {
    const frames = Array.from({ length: 11 }, (_, k) => 10 + k);
    none(sameFrames(denoised(10, 11), denoised(10, 11), frames, 'the second render against the first'), 'frames 10 to 20 denoised twice');
  }, TIMEOUT);

  it(`${AC[11]} frame 15 rendered alone into an empty store traces one frame's paths and equals frame 15 of the sequence`, () => {
    none(aloneFailures(), 'frame 15 denoised alone');
  }, TIMEOUT);

  it(`${AC[11]} planted denoiser_reads_previous_frame gives frame 15 alone another hash and fails, naming the frame`, () => {
    failsNaming(aloneFailures('denoiser_reads_previous_frame'), ['frame 15'], 'a denoiser that also reads the previous frame\'s color');
  }, TIMEOUT);
});
