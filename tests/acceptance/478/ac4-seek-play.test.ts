import { describe, expect, it } from 'vitest';
import { AC, FOG_BOX, fogBoxDoc, frameAt, framesOf, hashOf, none, only, requireMetal, runGpu, useDir, useGpu, view3dCall, writeJson, type GpuPlanted } from './helpers.ts';

const ID = AC[4];
const bin = useGpu();
const dir = useDir();
const AT = 12;
const FPS = 4;

function hashes(planted?: GpuPlanted): { played: string; sought: string } {
  const out = dir();
  const doc = writeJson(out, 'fog-box-drifting', fogBoxDoc({ id: 'fog-box-drifting', noise: { scale: 1, amount: 0.5, drift: 0.25 } }));
  const [played, sought] = runGpu(bin(), out, [
    view3dCall({ doc, size: FOG_BOX.size, frames: AT + 1, fps: FPS, capture: [AT] }),
    view3dCall({ doc, size: FOG_BOX.size, from: AT, frames: 1, fps: FPS, capture: [AT] }),
  ], planted);
  return { played: hashOf(frameAt(framesOf(played!, 'played'), AT, 'played'), 'played'), sought: hashOf(only(sought!, 'sought'), 'sought') };
}

describe(`${ID} the fog fixture seeked or played`, () => {
  it(`${ID} the frame at t has one pixel hash seeked or played, and a planted jitter by the frame count changes the seeked frame's hash`, () => {
    requireMetal();
    const right = hashes();
    none(right.played === right.sought ? [] : [`the fog box at frame ${AT} played (${right.played}) and sought (${right.sought}) differ by pixel hash`], 'seek and play');
    const jittered = hashes('froxel_jitter_by_frame_count');
    expect(jittered.sought, `--planted froxel_jitter_by_frame_count: the sought frame ${AT}'s pixel hash changes from the right program's ${right.sought}`).not.toBe(right.sought);
  }, 1_800_000);
});
