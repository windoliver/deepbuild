import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, linearOf, none, realtimeCall, useDir, useGpu } from '../2773/helpers.ts';
import { within } from '../6284/helpers.ts';
import { ANGLES, PLATE_SIZE, plateBesideItsTwin } from './fixtures.ts';
import { AC, runRaster, shareOfTwin, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ASKED = { 0: 0.96, 60: 0.93, 80: 0.59 } as const;

function platesOff(planted?: Planted): string[] {
  const out = dir();
  const replies = runRaster(gpu(), out, ANGLES.map((angle) => realtimeCall(plateBesideItsTwin(out, angle, { coat: 1 }))), planted);
  return ANGLES.flatMap((angle, k) => {
    const read = shareOfTwin(linearOf(out, replies[k]!, PLATE_SIZE, `the plate at ${angle}° in raster`), angle);
    return within(0.01, read, ASKED[angle]) ? [] : [`lacquered_glow at ${angle}° reads ${read.toFixed(3)} of its twin, not ${ASKED[angle].toFixed(3)} within 1%`];
  });
}

describe(`${AC[1]} a glowing black plate with coat 1 beside its twin with coat 0, in raster`, () => {
  it(`${AC[1]} the plate reads 0.960 of its twin at 0°, 0.930 at 60° and 0.590 at 80°, each within 1%`, () => {
    none(platesOff(), 'the coated plate beside its twin');
  }, TIMEOUT);

  it(`${AC[1]} a planted shader that adds emission outside the coat reads 1.000 at every angle and fails, naming the material, the angle and both values`, () => {
    const failures = platesOff('emission_outside_coat');
    for (const angle of ANGLES) failsNaming(failures, `lacquered_glow at ${angle}° reads 1.000 of its twin, not ${ASKED[angle].toFixed(3)}`, '--planted emission_outside_coat');
  }, TIMEOUT);
});
