import { describe, it } from 'vitest';
import { EXPORT_TIMES, LAMPLESS, LAMPLIT, SEEK_TIMES, liveViewTellingTwinApart, none, requireMetal, seekPlayFailures, stillAndExportFailures, useBins, useDir } from './helpers.ts';

const bin = useBins();
const dir = useDir();
const LAMPS = 'the look\'s back lamps';

describe('#5244 a still, an export frame and seek against play light the paper with the look\'s lamps as the live view does', () => {
  it('a png still at 1 s and each png_seq export frame of [0.5 s, 1.5 s) at 4 fps, of a sheet backlit by its look\'s light.back lamps under a dollying camera, equal the live view\'s frames by pixel hash, where the live view lights the sheet otherwise than the same look without lamps', () => {
    requireMetal();
    const live = liveViewTellingTwinApart(bin('deep-gpu'), dir(), LAMPLIT, LAMPLESS, EXPORT_TIMES, LAMPS);
    none(stillAndExportFailures(bin('deep-show'), dir(), LAMPLIT, live), 'the still and every export frame light the paper with the look\'s lamps as the live view does');
  });

  it('at 0.5 s, 1 s and 1.5 s of a sheet backlit by its look\'s light.back lamps, the play side\'s and the seek side\'s GPU pixel hashes each equal the live view\'s frame\'s, where the live view lights the sheet otherwise than the same look without lamps', () => {
    requireMetal();
    const live = liveViewTellingTwinApart(bin('deep-gpu'), dir(), LAMPLIT, LAMPLESS, SEEK_TIMES, LAMPS);
    none(seekPlayFailures(bin('deep-show'), dir(), LAMPLIT, live), 'each side of seek against play lights the paper with the look\'s lamps as the live view does');
  });
});
