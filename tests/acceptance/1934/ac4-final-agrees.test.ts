import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, finalCall, linearOf, none, realtimeCall, useDir, useGpu } from '../2773/helpers.ts';
import { within } from '../6284/helpers.ts';
import { ANGLES, PLATE_SIZE, plateBesideItsTwin } from './fixtures.ts';
import { AC, plateMean, runWithRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SAMPLES = 4096;

function finalsOff(planted?: Planted): string[] {
  const out = dir();
  const calls = ANGLES.map((angle) => plateBesideItsTwin(out, angle, { coat: 1 })).flatMap((drawn) => [realtimeCall(drawn), finalCall(drawn, { samples: SAMPLES })]);
  const replies = runWithRays(gpu(), out, calls, planted);
  return ANGLES.flatMap((angle, k) => {
    const [raster, traced] = [replies[2 * k]!, replies[2 * k + 1]!].map((reply, path) =>
      plateMean(linearOf(out, reply, PLATE_SIZE, `the plate at ${angle}° ${path === 0 ? 'in raster' : 'path traced'}`), 'lacquered_glow', angle)) as [number, number];
    return within(0.01, traced, raster) ? [] : [`the path-traced final of lacquered_glow at ${angle}° reads ${(traced / raster).toFixed(2)} × raster (${traced.toFixed(3)} and ${raster.toFixed(3)}), more than 1% apart`];
  });
}

describe(`${AC[4]} the glowing plate with coat 1 in a path-traced final, 512² at 4,096 samples`, () => {
  it(`${AC[4]} the plate's region mean is within 1% of raster's at 0°, 60° and 80°`, () => {
    none(finalsOff(), 'the traced plate beside raster\'s');
  }, TIMEOUT);

  it(`${AC[4]} a planted tracer that leaves emission outside the coat reads 1.69 × raster at 80° and fails, naming the path`, () => {
    failsNaming(finalsOff('final_emission_outside_coat'), 'the path-traced final of lacquered_glow at 80° reads 1.69 × raster', '--planted final_emission_outside_coat');
  }, TIMEOUT);
});
