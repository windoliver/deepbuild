import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, linearOf, none, realtimeCall, useDir, useGpu } from '../2773/helpers.ts';
import { within } from '../6284/helpers.ts';
import { PLATE_SIZE, plateBesideItsTwin } from './fixtures.ts';
import { AC, runRaster, shareOfTwin, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ROUGHNESSES = [0.03, 0.5] as const;

function halfCoatOff(planted?: Planted): string[] {
  const out = dir();
  const replies = runRaster(gpu(), out, ROUGHNESSES.map((coat_roughness) => realtimeCall(plateBesideItsTwin(out, 80, { coat: 0.5, coat_roughness }))), planted);
  const [smooth, rough] = replies.map((reply, k) => shareOfTwin(linearOf(out, reply, PLATE_SIZE, `the plate at coat 0.5 and coat_roughness ${ROUGHNESSES[k]!}`), 80)) as [number, number];
  return [
    ...(within(0.01, smooth, 0.795) ? [] : [`lacquered_glow with coat 0.5 at 80° reads ${smooth.toFixed(3)} of its twin, not 0.795 within 1%`]),
    ...(within(0.005, rough, smooth) ? [] : [`lacquered_glow with coat 0.5 at 80° reads ${smooth.toFixed(4)} at coat_roughness 0.03 and ${rough.toFixed(4)} at 0.5, 0.5% apart or more`]),
  ];
}

describe(`${AC[2]} the glowing plate with coat 0.5 at 80°, in raster`, () => {
  it(`${AC[2]} the plate reads 0.795 of its twin within 1%, and under 0.5% apart at coat_roughness 0.03 and 0.5`, () => {
    none(halfCoatOff(), 'the plate with half a coat');
  }, TIMEOUT);

  it(`${AC[2]} a planted shader that takes the Fresnel at the coat's full weight reads 0.590 and fails`, () => {
    failsNaming(halfCoatOff('emission_under_full_coat'), 'lacquered_glow with coat 0.5 at 80° reads 0.590 of its twin', '--planted emission_under_full_coat');
  }, TIMEOUT);
});
