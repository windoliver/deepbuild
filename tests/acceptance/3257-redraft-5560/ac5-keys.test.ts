import { describe, it } from 'vitest';
import { TIMEOUT, none, runGpu, useDir, useGpu, type JsonObject } from '../1634/helpers.ts';
import { TWO_CUTOFFS, twoCutoffs } from '../3257/chains.ts';
import { AC, FRAME, camera, cutout, drawCall, drawnShare, frameOf, points, scene, square, writeMap } from '../3257/helpers.ts';
import { requireReferenceMac } from './machine.ts';

const bin = useGpu();
const dir = useDir();
const twoSquaresDoc = (sha: string): JsonObject => scene('two-cutoffs', {
  cam: camera(16), mat_5: cutout(sha, 0.5), mat_3: cutout(sha, 0.3), at_5: square('mat_5', -2), at_3: square('mat_3', 2),
});

describe(`${AC[5]} a chain is keyed by its role and its cutoff`, () => {
  it(`${AC[5]} two squares sampling the one image at cutoffs 0.5 and 0.3 draw each its own share`, () => {
    requireReferenceMac();
    const out = dir();
    const image = writeMap(out, 'image', twoCutoffs());
    const [reply] = runGpu(bin(), out, [drawCall(out, 'two-cutoffs', twoSquaresDoc(image.sha), [image], ['ids'])]);
    const frame = frameOf(out, reply!, FRAME, 'the two squares');
    const drawn = ([['at_5', 0.5, -32], ['at_3', 0.3, 32]] as const).map(([id, c, dx]) => ({ c, share: drawnShare(frame, id, 32, `the square at cutoff ${c}`, FRAME[0] / 2 + dx) }));
    console.log(`${AC[5]}: drawn at 32 px across: ${drawn.map((d) => `cutoff ${d.c} ${points(d.share)}`).join(', ')}`);
    none(drawn.flatMap((d) => (Math.abs(d.share - TWO_CUTOFFS[d.c]) <= 0.03 ? [] : [`the square at cutoff ${d.c} draws ${points(d.share)} of its px, not its own ${points(TWO_CUTOFFS[d.c])} within 3 points`])), 'the two squares');
  }, TIMEOUT);
});
