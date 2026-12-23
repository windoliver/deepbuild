import { describe, it } from 'vitest';
import { mappedFloorAndGloss } from './fixtures.ts';
import { AC, TIMEOUT, failsNaming, finalCall, frameHashes, none, runTraced, useDir, useGpu, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function framesApart(planted?: Planted): string[] {
  const out = dir(); const scene = mappedFloorAndGloss(out);
  const [of16, of64] = runTraced(gpu(), out, [16, 64].map((batch) => finalCall(scene, { samples: 64, batch }, { from: 15, frames: 1 })), planted)
    .map((reply, k) => frameHashes(reply, `frame 15 in batches of ${[16, 64][k]}`).join());
  return of16 === of64 ? [] : [`frame 15 hashes to ${of16} in batches of 16 samples and to ${of64} in batches of 64`];
}

describe(`${AC[8]} frame 15 of a final of a mapped floor and its glossy reflection, in two batch sizes`, () => {
  it(`${AC[8]} batches of 16 and of 64 samples give one hash`, () => {
    none(framesApart(), 'the batches');
  }, TIMEOUT);

  it(`${AC[8]} a planted footprint taken from a neighboring pixel's hit changes with the batch, naming the frame`, () => {
    failsNaming(framesApart('footprint_from_neighbor_pixel'), 'frame 15', '--planted footprint_from_neighbor_pixel');
  }, TIMEOUT);
});
