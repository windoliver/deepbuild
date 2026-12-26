import { describe, it } from 'vitest';
import { productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, finalOf, frameAt, framesOf, hashesByFrame, none, runFinals, sub, uniformHdr, useDir, useGpu, writeJson,
  type JsonObject, type PathFields, type Planted, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [192, 108];
let runs = 0;

interface Rendered { linear: Map<number, string>; final: Map<number, string>; receipt: Map<number, string> }
function render(planted: Planted | undefined, from: number, frames: number, path: PathFields, what: string): Rendered {
  const out = dir(); const run = sub(out, `run-${++runs}`); const env = uniformHdr(run);
  const doc = writeJson(run, 'product', productDoc(env.sha, SIZE));
  const [reply] = runFinals(gpu(), run, [finalCall(doc, { path, size: SIZE, from, frames, store: sub(run, 'store'), assets: { [env.sha]: env.path } })], planted);
  const all = framesOf(reply!, what);
  const at = (n: number): JsonObject => frameAt(all, n, what);
  const range = Array.from({ length: frames }, (_, k) => from + k);
  return {
    linear: new Map(range.map((n) => [n, String(at(n)['linear'])])),
    final: new Map(range.map((n) => [n, String(at(n)['final'])])),
    receipt: hashesByFrame(finalOf(reply!, what), from),
  };
}
function differences(a: Rendered, b: Rendered, frames: number[], what: string): string[] {
  const out: string[] = [];
  for (const n of frames) for (const key of ['linear', 'final', 'receipt'] as const) {
    if (a[key].get(n) !== b[key].get(n)) out.push(`frame ${n}: ${what}: the ${key === 'receipt' ? "receipt's frame hash" : `${key} target`} differs (${a[key].get(n)} against ${b[key].get(n)})`);
  }
  return out;
}
const FRAMES = Array.from({ length: 11 }, (_, k) => 10 + k);
function aloneAgainstSequence(planted?: Planted): string[] {
  const sequence = render(planted, 10, 11, { samples: 16 }, 'frames 10 to 20 of the final');
  const alone = render(planted, 15, 1, { samples: 16 }, 'frame 15 rendered alone');
  return differences(sequence, alone, [15], 'frame 15 alone against frame 15 of the sequence');
}
function batchesAgainstEachOther(planted?: Planted): string[] {
  const sixteen = render(planted, 15, 1, { samples: 256, batch: 16 }, 'frame 15 in batches of 16 samples');
  const sixtyFour = render(planted, 15, 1, { samples: 256, batch: 64 }, 'frame 15 in batches of 64 samples');
  return differences(sixteen, sixtyFour, [15], 'batches of 16 against batches of 64');
}

describe(`${AC[2]} a final replays byte for byte and a frame depends on its own index alone`, () => {
  it(`${AC[2]} frames 10 to 20 rendered twice are byte-identical, and frame 15 rendered alone equals frame 15 of the sequence`, () => {
    const first = render(undefined, 10, 11, { samples: 16 }, 'the first render of frames 10 to 20');
    const second = render(undefined, 10, 11, { samples: 16 }, 'the second render of frames 10 to 20');
    none(differences(first, second, FRAMES, 'the second render against the first'), 'frames 10 to 20 rendered twice');
    none(aloneAgainstSequence(), 'frame 15 rendered alone');
  }, TIMEOUT);

  it(`${AC[2]} frame 15 rendered in batches of 16 and of 64 samples gives one hash`, () => {
    none(batchesAgainstEachOther(), 'frame 15 in batches of 16 and of 64 samples');
  }, TIMEOUT);

  it(`${AC[2]} planted seed_from_render_order gives frame 15 alone another hash and fails`, () => {
    failsNaming(aloneAgainstSequence('seed_from_render_order'), ['frame 15'], 'a final seeded from the render order');
  }, TIMEOUT);

  it(`${AC[2]} planted batch_partials_summed gives the two batch sizes two hashes and fails`, () => {
    failsNaming(batchesAgainstEachOther('batch_partials_summed'), ['frame 15'], 'a final job that sums per-batch partials');
  }, TIMEOUT);
});
