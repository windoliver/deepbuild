import { describe, it } from 'vitest';
import { DOCUMENT_LOOK, EXPORT_TIMES, SEEK_TIMES, SHOT_LOOK, liveViewTellingTwinApart, none, requireMetal, seekPlayFailures, stillAndExportFailures, useBins, useDir } from './helpers.ts';

const bin = useBins();
const dir = useDir();
const OWN_LOOK = 'its shot naming the parchment look';

describe('#5244 a still, an export frame and seek against play pick the paper of a shot\'s own look as the live view does', () => {
  it('a png still at 1 s and each png_seq export frame of [0.5 s, 1.5 s) at 4 fps, of a 2D film whose one panning shot names a parchment look of its own over a document on an aged sheet, equal the live view\'s frames by pixel hash, where the live view draws the paper otherwise than the same shot under the document\'s look', () => {
    requireMetal();
    const live = liveViewTellingTwinApart(bin('deep-gpu'), dir(), SHOT_LOOK, DOCUMENT_LOOK, EXPORT_TIMES, OWN_LOOK);
    none(stillAndExportFailures(bin('deep-show'), dir(), SHOT_LOOK, live), 'the still and every export frame draw the paper of the shot\'s own look as the live view does');
  });

  it('at 0.5 s, 1 s and 1.5 s of a 2D film whose one panning shot names a parchment look of its own, the play side\'s and the seek side\'s GPU pixel hashes each equal the live view\'s frame\'s, where the live view draws the paper otherwise than the same shot under the document\'s look', () => {
    requireMetal();
    const live = liveViewTellingTwinApart(bin('deep-gpu'), dir(), SHOT_LOOK, DOCUMENT_LOOK, SEEK_TIMES, OWN_LOOK);
    none(seekPlayFailures(bin('deep-show'), dir(), SHOT_LOOK, live), 'each side of seek against play draws the paper of the shot\'s own look as the live view does');
  });
});
