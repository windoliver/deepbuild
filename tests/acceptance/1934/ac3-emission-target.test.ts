import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, onlyFrame, realtimeCall, useDir, useGpu } from '../2773/helpers.ts';
import { readNamed } from '../431/helpers.ts';
import { within } from '../6284/helpers.ts';
import { PLATE_SIZE, emissionTargetOfThePlates } from './fixtures.ts';
import { AC, runRaster, shareOfTwin, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function targetOff(planted?: Planted): string[] {
  const out = dir(); const what = 'the core\'s `emission` target at 80°';
  const [reply] = runRaster(gpu(), out, [{ ...realtimeCall(emissionTargetOfThePlates(out, 80, { coat: 1 })), targets: ['pre_tone'] }], planted);
  const file = readNamed(out, onlyFrame(reply!, what)['pre_tone'], 'f32', what);
  const read = shareOfTwin({ at: (x, y, c) => file.readFloatLE((y * PLATE_SIZE[0] + x) * 16 + c * 4) }, 80);
  return within(0.01, read, 0.59) ? [] : [`${what}: lacquered_glow reads ${read.toFixed(3)} of its twin, not 0.590 within 1%`];
}

describe(`${AC[3]} the core's emission target, shown by a pass that puts it in place of the frame's color`, () => {
  it(`${AC[3]} at 80° with coat 1 the plate's region mean is 0.590 of its twin's within 1%`, () => {
    none(targetOff(), 'the emission target');
  }, TIMEOUT);

  it(`${AC[3]} a planted target that writes the undimmed emission reads 1.000 and fails, naming the target`, () => {
    failsNaming(targetOff('emission_target_undimmed'), 'the core\'s `emission` target at 80°: lacquered_glow reads 1.000 of its twin', '--planted emission_target_undimmed');
  }, TIMEOUT);
});
