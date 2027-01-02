import { describe, expect, it } from 'vitest';
import { CUT_FRAME, TIMEOUT, firstFrameCovering, useShow, type Kind, type Progress } from './helpers.ts';

const show = useShow();
const EASES: Progress[] = ['in_cubic', 'out_cubic'];

function framesOffTheCut(kinds: readonly Kind[], share: number): string[] {
  return kinds.flatMap((kind) => EASES.flatMap((progress) => {
    const frame = firstFrameCovering(show.bin(), show.evidence(), kind, progress, share);
    return frame !== null && Math.abs(frame - CUT_FRAME) <= 1
      ? []
      : [`${kind} with ${progress}: the incoming side first covers ${share} of the picture at frame ${frame}, the cut is frame ${CUT_FRAME}`];
  }));
}

describe('#142.ee5f5cff a reveal-aligned transition reveals on the cut', () => {
  it('#142.ee5f5cff a reveal-aligned wipe and zoom-through first show the incoming side over half the picture within one frame of the cut', () => {
    expect(framesOffTheCut(['wipe', 'zoom_through'], 0.5)).toEqual([]);
  }, TIMEOUT);

  it('#142.ee5f5cff a reveal-aligned push first has the incoming side through 90% of its travel within one frame of the cut', () => {
    expect(framesOffTheCut(['push'], 0.9)).toEqual([]);
  }, TIMEOUT);
});
