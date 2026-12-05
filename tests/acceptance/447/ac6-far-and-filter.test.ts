import { describe, it } from 'vitest';
import {
  AC, type JsonObject, box, camera, environmentOf, failsNaming, framesOf, frameAt, linearChannel, material, matte, none, only, physicalSky, probeIn,
  reflectionProbe, requireMetal, runGpu, sessionDoc, sun, toward, useDir, useGpu, view3dCall, writeJson, type GpuPlanted,
} from './helpers.ts';

const ID = AC[6];
const bin = useGpu();
const dir = useDir();
const SIZE: [number, number] = [160, 96];

function courtyard(far: number, beacon: boolean): JsonObject {
  return sessionDoc(`courtyard-${far}-${beacon}`, SIZE, {
    cam: camera([0, 1.6, -6], [0, 1, 0], 60), sky: physicalSky(), stone: matte(0.5),
    glow: material({ base_color: [1, 1, 1, 1], emission: [1, 0.2, 0.1, 1], emission_strength: 40 }),
    ground: box([40, 0.2, 40], [0, -0.1, 0], { material: 'stone' }), plinth: box([0.6, 0.6, 0.6], [1.5, 0.3, 0], { material: 'stone' }),
    ...(beacon ? { beacon: box([0.8, 0.8, 0.8], [5, 1, 0], { material: 'glow' }) } : {}),
    sun: sun(80_000, toward(35), { shadow: true }),
    probe: reflectionProbe([0, 1, 0], [1, 1, 1], { far, shadows: false }),
  });
}

function farFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const [near, without, wide] = runGpu(bin(), out, [
    view3dCall({ doc: writeJson(out, 'near', courtyard(4, true)), size: SIZE, probes: true }),
    view3dCall({ doc: writeJson(out, 'without', courtyard(4, false)), size: SIZE, probes: true }),
    view3dCall({ doc: writeJson(out, 'wide', courtyard(6, true)), size: SIZE, probes: true }),
  ], planted);
  const n = probeIn(only(near!, 'far 4 m'), 'probe', 'far 4 m');
  const w = probeIn(only(without!, 'no beacon'), 'probe', 'no beacon');
  const x = probeIn(only(wide!, 'far 6 m'), 'probe', 'far 6 m');
  const failures: string[] = [];
  if (n.pixel_hash === null || n.pixel_hash !== w.pixel_hash) failures.push(`with far 4 m the capture ${n.pixel_hash} differs from the courtyard without the beacon 5 m away, ${w.pixel_hash}: it sees beyond far`);
  if (n.key !== w.key) failures.push('with far 4 m the beacon 5 m away joins the capture\'s key');
  if (x.pixel_hash === w.pixel_hash) failures.push('with far 6 m the beacon 5 m away still doesn\'t show in the capture, so the control proves nothing');
  return failures;
}

function filterFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const moving = writeJson(out, 'moving', { ...courtyard(4, false), channels: { arc: linearChannel('items/sun/at/rot/0', -35, -20, 10) } });
  const fixed = writeJson(out, 'fixed', courtyard(4, false));
  const [played, sought, still, stillClean] = runGpu(bin(), out, [
    view3dCall({ doc: moving, size: SIZE, frames: 5, fps: 4, capture: 'every', environment: true }),
    view3dCall({ doc: moving, size: SIZE, from: 4, frames: 1, fps: 4, capture: [4], environment: true }),
    view3dCall({ doc: fixed, size: SIZE, frames: 5, fps: 4, capture: 'every', environment: true }),
    view3dCall({ doc: fixed, size: SIZE, from: 4, frames: 1, fps: 4, capture: [4], environment: true }),
  ], planted);
  const failures: string[] = [];
  const m = framesOf(played!, 'the moving sun'); const s = framesOf(still!, 'the fixed sun');
  for (let k = 0; k < 5; k++) {
    const em = environmentOf(frameAt(m, k, 'the moving sun'), 'the moving sun');
    if (em.filter !== 'fast') failures.push(`the moving sun's frame ${k} prefilters with ${em.filter}, not the fast filter`);
    const es = environmentOf(frameAt(s, k, 'the fixed sun'), 'the fixed sun');
    if (es.filter !== 'ggx') failures.push(`the fixed sun's frame ${k} prefilters with ${es.filter}, not ggx`);
    if (k > 0 && es.built) failures.push(`the fixed sun's environment is prefiltered again at frame ${k}, with its key still`);
  }
  const movingClean = environmentOf(only(sought!, 'the moving sun, sought'), 'the moving sun, sought');
  if (environmentOf(frameAt(m, 4, 'the moving sun'), 'the moving sun').pixel_hash !== movingClean.pixel_hash) failures.push('the moving sun\'s environment at frame 4 differs from its clean rebuild');
  const fixedClean = environmentOf(only(stillClean!, 'the fixed sun, sought'), 'the fixed sun, sought');
  if (environmentOf(frameAt(s, 4, 'the fixed sun'), 'the fixed sun').pixel_hash !== fixedClean.pixel_hash) failures.push('the fixed sun\'s environment at frame 4 differs from its clean rebuild');
  return failures;
}

describe(`${ID} the capture's far and the prefilter's choice`, () => {
  it(`${ID} a capture with shadows off and far 4 m ignores a beacon 5 m away, by pixel hash and key, and a capture that ignores far fails`, () => {
    requireMetal();
    none(farFailures(), 'the capture and far');
    failsNaming(farFailures('probe_capture_ignores_far'), ['sees beyond far'], '--planted probe_capture_ignores_far');
  }, 1_800_000);

  it(`${ID} a moving sun prefilters with the fast filter and a fixed sun with GGX, each equal to its clean rebuild, and a prefilter that is always fast fails naming the fixed sun`, () => {
    requireMetal();
    none(filterFailures(), 'the prefilter');
    failsNaming(filterFailures('prefilter_fast_always'), ['the fixed sun\'s frame'], '--planted prefilter_fast_always');
  }, 1_800_000);
});
