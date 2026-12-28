import { describe, it } from 'vitest';
import {
  AC, A_MOVED_AIM, CUT, WAYS, blur, cutDoc, failsNaming, finalOf, frameAt, heldDoc, look, none, requireMetal, runGpu, useDir, useGpu, view3d,
  viewProblems, writeJson, type Planted,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

function firstBFrameProblems(planted?: Planted): string[] {
  const out = dir();
  const eight = look({ motionBlur: blur('samples', 8) });
  const [cut, held, moved] = runGpu(bin(), out, [
    view3d(writeJson(out, 'cut', cutDoc()), eight, { from: CUT - 1, frames: 2 }, [CUT - 1, CUT]),
    view3d(writeJson(out, 'held', heldDoc()), eight, WAYS.seek),
    view3d(writeJson(out, 'cut-a-moved', cutDoc(A_MOVED_AIM)), eight, WAYS.seek),
  ], planted);
  const lastA = finalOf(out, frameAt(cut!, CUT - 1, 'the cut'), 'the cut\'s frame 23, the last A frame');
  const firstB = finalOf(out, frameAt(cut!, CUT, 'the cut'), 'the cut\'s frame 24, the first B frame');
  const heldB = finalOf(out, frameAt(held!, CUT, 'B held'), 'frame 24 with B held across the whole shutter');
  const movedB = finalOf(out, frameAt(moved!, CUT, 'the cut with only A changed'), 'frame 24 of the cut with only A changed');
  console.log(`${AC[1]}${planted ? ` (${planted})` : ''}: frame 24 ${firstB.hash.slice(0, 12)}, B held ${heldB.hash.slice(0, 12)}, A changed ${movedB.hash.slice(0, 12)}`);
  return [
    ...viewProblems(lastA, 'A'),
    ...viewProblems(heldB, 'B'),
    ...viewProblems(firstB, 'B'),
    ...(firstB.hash === heldB.hash ? [] : [`${firstB.what} differs from ${heldB.what}`]),
    ...(movedB.hash === firstB.hash ? [] : [`${movedB.what} differs from ${firstB.what}`]),
  ];
}

describe(`${AC[1]} a hard cut keeps the outgoing camera out of the shutter samples`, () => {
  it(`${AC[1]} with eight centred samples the first B frame equals B held across the whole shutter, shows only B, and doesn't change when only A changes`, () => {
    requireMetal();
    none(firstBFrameProblems(), 'the first B frame after the cut at 1 s');
  }, 1_800_000);

  it(`${AC[1]} a planted outgoing-camera sample in the average (--planted shutter_samples_outgoing_camera) fails, naming the first B frame and the outgoing red panel`, () => {
    requireMetal();
    failsNaming(firstBFrameProblems('shutter_samples_outgoing_camera'), ['the first B frame differs from frame 24 with B held', 'outgoing red panel'], '--planted shutter_samples_outgoing_camera');
  }, 1_800_000);
});
