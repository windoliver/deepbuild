import { describe, expect, it } from 'vitest';
import { FRAMES_A_SECOND, TIMEOUT, cornerColor, drawFrames, incomingShare, revealAlignedFilm, useShow, type JsonObject } from './helpers.ts';

const show = useShow();
const CUT = 2 * FRAMES_A_SECOND;
const SCANNED = Array.from({ length: 2 * FRAMES_A_SECOND + 1 }, (_, i) => CUT - FRAMES_A_SECOND + i);

const KINDS: { kind: string; fields: JsonObject; revealedAt: number }[] = [
  { kind: 'push', fields: { angle: 0 }, revealedAt: 0.9 },
  { kind: 'wipe', fields: { angle: 0, feather: 0 }, revealedAt: 0.5 },
  { kind: 'zoom_through', fields: { center: [0.5, 0.5] }, revealedAt: 0.5 },
];

describe('#142.ee5f5cff a reveal-aligned transition lands its reveal on the cut', () => {
  it('#142.ee5f5cff a push drawn at 90% of its travel, and a wipe and a zoom-through drawn with the incoming side over half the picture, each first reach it within one frame of the cut', () => {
    const failures: string[] = [];
    for (const { kind, fields, revealedAt } of KINDS) {
      const images = drawFrames(show.bin(), show.evidence(), revealAlignedFilm(kind, fields), SCANNED);
      const outgoing = cornerColor(images[0]!);
      const incoming = cornerColor(images.at(-1)!);
      expect(incoming, `${kind}: the two sides differ in color`).not.toEqual(outgoing);
      const shares = images.map((image) => incomingShare(image, outgoing, incoming));
      const revealed = shares.findIndex((share) => share >= revealedAt);
      const off = SCANNED[revealed]! - CUT;
      if (Math.abs(off) > 1) failures.push(`${kind}: the incoming side first covers ${revealedAt} of the picture ${off} frames from the cut`);
      if (!(shares[revealed - 1]! > 0.1)) failures.push(`${kind}: no frame before the reveal draws the incoming side coming in`);
    }
    expect(failures).toEqual([]);
  }, TIMEOUT);
});
