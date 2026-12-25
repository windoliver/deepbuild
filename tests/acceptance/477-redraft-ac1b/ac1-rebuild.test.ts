import { describe, it } from 'vitest';
import { useDir, useGpu } from '../178/helpers.ts';
import { TIMEOUT, failsNaming, inconclusive, none, requireMetal } from '../476/helpers.ts';
import { envelopeCall } from './fixtures.ts';
import { AC1, PLANTED, REBUILD, countedRebuilds, missingPasses, runEnvelope, sceneRow, tooFewReadings } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SECONDS = 1;
const PIXELS: [number, number] = [960, 600];

const play = (planted?: typeof PLANTED) =>
  runEnvelope(gpu(), dir(), envelopeCall(dir(), PIXELS, { seconds: SECONDS, warmup: 10, report: ['frames'] }), planted);

describe(`${AC1} the combined envelope with rays on, without a clock`, () => {
  it(`${AC1} the envelope's scene times ray-traced light beside skin, hair, a volume, frame history and text, and every frame of its moving scene counts its top-level rebuild in its frame time`, () => {
    requireMetal();
    const reply = play();
    none(missingPasses(sceneRow(reply)), 'the passes in the scene\'s frame time');
    const counted = countedRebuilds(reply, SECONDS);
    none(counted.failures, 'the top-level rebuild in each moving frame\'s time');
    if (tooFewReadings(counted)) inconclusive(`${counted.invalid} of ${counted.frames} frames have no valid GPU reading`);
  }, TIMEOUT);

  it(`${AC1} the planted envelope that builds the structures outside any timed pass fails, naming ${REBUILD} in its passes and in each moving frame`, () => {
    requireMetal();
    const reply = play(PLANTED);
    failsNaming(missingPasses(sceneRow(reply)), [REBUILD], `${PLANTED}, in the scene's passes`);
    failsNaming(countedRebuilds(reply, SECONDS).failures, [`run 1 frame 0 moves the scene and its frame time lists no ${REBUILD}`], PLANTED);
  }, TIMEOUT);
});
