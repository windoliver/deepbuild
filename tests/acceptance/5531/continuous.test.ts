import { describe, it } from 'vitest';
import {
  AC, A_AIM, B_AIM, CUT, WAYS, blur, controlDoc, failsNaming, frameAt, glideDoc, look, none, reads, requireMetal, runGpu, useDir, useGpu,
  velocityOf, view3d, worstOnMarker, writeJson, type JsonObject, type Planted, type Velocity,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const METHODS = ['velocity', 'samples'] as const;

function markerVelocities(doc: JsonObject, name: string, planted?: Planted): Velocity[] {
  const out = dir();
  const path = writeJson(out, name, doc);
  return runGpu(bin(), out, METHODS.map((m) => view3d(path, look({ motionBlur: blur(m, 8) }), WAYS.seek)), planted)
    .map((r, i) => velocityOf(out, frameAt(r, CUT, `${name} under ${METHODS[i]} blur`), `${name}'s frame 24 under ${METHODS[i]} blur`));
}

function controlProblems(planted?: Planted): string[] {
  return markerVelocities(controlDoc(), 'the single-shot control', planted).flatMap((v) => {
    const worst = worstOnMarker(v, B_AIM, ([x]) => Math.abs(Math.abs(x) - 10));
    console.log(`${AC[3]}${planted ? ` (${planted})` : ''}: ${v.what}: worst marker reading ${reads(worst)}`);
    return worst.off <= 0.1 ? [] : [`${v.what}: the velocity target at the moving marker's interior reads ${reads(worst)}, a horizontal displacement not 10 ± 0.1 px`];
  });
}

function glideProblems(): string[] {
  return markerVelocities(glideDoc(), 'the glide').flatMap((v) => {
    const worst = worstOnMarker(v, A_AIM, ([x, y]) => Math.max(Math.abs(x + 5), Math.abs(y)));
    console.log(`${AC[3]}: ${v.what}: worst marker reading ${reads(worst)}`);
    return worst.off <= 0.1 ? [] : [`${v.what}: the velocity target at the marker's interior reads ${reads(worst)}, not the gliding camera's (−5, 0) ± 0.1 px`];
  });
}

describe(`${AC[3]} continuous motion keeps its travel over the same shutter`, () => {
  it(`${AC[3]} the marker moving at 480 px/s in a single orthographic shot reads a horizontal displacement of 10 ± 0.1 px at frame 24`, () => {
    requireMetal();
    none(controlProblems(), 'the continuous-motion control');
  }, 1_800_000);

  it(`${AC[3]} a linear glide from A into B starting at 1 s keeps its evaluated camera's motion: the still marker reads (−5, 0) ± 0.1 px at frame 24`, () => {
    requireMetal();
    none(glideProblems(), 'the glide into B');
  }, 1_800_000);

  it(`${AC[3]} a variant that zeroes all motion (--planted shutter_zeroes_motion) loses the continuous control, naming the moving marker`, () => {
    requireMetal();
    failsNaming(controlProblems('shutter_zeroes_motion'), ['moving marker', 'not 10 ± 0.1 px'], '--planted shutter_zeroes_motion');
  }, 1_800_000);
});
