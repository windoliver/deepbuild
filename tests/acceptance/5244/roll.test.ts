import { describe, it } from 'vitest';
import { EXPORT_TIMES, ROLLED, SEEK_TIMES, UNROLLED, liveViewTellingTwinApart, none, requireMetal, seekPlayFailures, stillAndExportFailures, useBins, useDir } from './helpers.ts';

const bin = useBins();
const dir = useDir();
const ROLL = 'its shot\'s 12° camera roll';

describe('#5244 a still, an export frame and seek against play roll the paper with a film side\'s camera roll as the live view does', () => {
  it('a png still at 1 s and each png_seq export frame of [0.5 s, 1.5 s) at 4 fps, of a 2D film whose one panning shot holds a 12° roll over an aged sheet, equal the live view\'s frames by pixel hash, where the live view draws the sheet otherwise than the same shot unrolled', () => {
    requireMetal();
    const live = liveViewTellingTwinApart(bin('deep-gpu'), dir(), ROLLED, UNROLLED, EXPORT_TIMES, ROLL);
    none(stillAndExportFailures(bin('deep-show'), dir(), ROLLED, live), 'the still and every export frame roll the paper with the shot\'s camera roll as the live view does');
  });

  it('at 0.5 s, 1 s and 1.5 s of a 2D film whose one panning shot holds a 12° roll over an aged sheet, the play side\'s and the seek side\'s GPU pixel hashes each equal the live view\'s frame\'s, where the live view draws the sheet otherwise than the same shot unrolled', () => {
    requireMetal();
    const live = liveViewTellingTwinApart(bin('deep-gpu'), dir(), ROLLED, UNROLLED, SEEK_TIMES, ROLL);
    none(seekPlayFailures(bin('deep-show'), dir(), ROLLED, live), 'each side of seek against play rolls the paper with the shot\'s camera roll as the live view does');
  });
});
