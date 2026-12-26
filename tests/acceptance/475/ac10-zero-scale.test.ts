import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, WHITE_AMBIENT_SKY, arr, box, channel, expectLight, failsNaming, frameAt, framesOf, look, matte, none, num, obj, orthoDown,
  requireMetal, runWithRays, sceneDoc, shown, str, sun, useDir, useGpu, writeJson, type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: [number, number] = [320, 240];
const FPS = 20;
const FRAMES = 14;
const AT_ZERO = [0, 1, 2];
const GROWN = 13;

function growDoc(withPart: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: orthoDown([0, 0, 0], 4, 6), sky: WHITE_AMBIENT_SKY, grey: matte(0.6),
    floor: box([8, 8, 0.1], [0, 0, -0.05], { material: 'grey' }),
    block: box([0.6, 0.6, 0.6], [-1, 0.5, 0.3], { material: 'grey' }),
    sun: sun(2, [25, 30, 0]),
  };
  if (withPart) items['part'] = { ...box([0.8, 0.8, 0.8], [0.8, -0.4, 0.9], { material: 'grey' }), at: { pos: [0.8, -0.4, 0.9], scale: [0, 0, 0] } };
  const keys: [number, number][] = [[0, 0], [0.1, 0], [0.6, 1]];
  return sceneDoc(withPart ? 'grow' : 'grow-removed', SIZE, items, {
    light_policy: { rays: 'auto', effects: ['shadows', 'ao'] },
    ...(withPart ? { channels: { sx: channel('items/part/at/scale/0', keys), sy: channel('items/part/at/scale/1', keys), sz: channel('items/part/at/scale/2', keys) } } : {}),
  });
}

function zeroScaleFailures(planted?: Planted): string[] {
  const out = dir();
  const call = (doc: JsonObject, name: string): JsonObject => ({
    call: 'view3d', doc: writeJson(out, name, doc), look: look({ ao: true }), size: SIZE, fps: FPS, from: 0, frames: FRAMES, capture: 'every', targets: ['final'],
    receipt: true, instances: true, finite: true, errors: true,
  });
  const [grown, removed] = runWithRays(gpu(), out, [call(growDoc(true), 'grow'), call(growDoc(false), 'removed')], planted);
  expectLight(grown!, 'rays', 'the growing part');
  expectLight(removed!, 'rays', 'the part removed');
  const frames = framesOf(grown!, 'the growing part'); const without = framesOf(removed!, 'the part removed');
  const failures: string[] = [];
  const instances = (f: JsonObject, what: string): string[] => arr(obj(f['top_level'], `${what}: top_level`)['instances'], `${what}: top_level.instances`).map((i, k) => str(i, `${what}: instance ${k}`));
  for (let n = 0; n < FRAMES; n++) {
    const f = frameAt(frames, n, 'the growing part');
    const nonfinite = num(f['nonfinite'], `frame ${n}: nonfinite`);
    if (nonfinite !== 0) failures.push(`frame ${n}: frames.finite counts ${nonfinite} non-finite values`);
  }
  for (const n of AT_ZERO) {
    const f = frameAt(frames, n, 'the growing part');
    if (instances(f, `frame ${n}`).includes('part')) failures.push(`frame ${n}: the top level holds an instance of part at scale 0`);
    const a = f['pixel_hash']; const b = frameAt(without, n, 'the part removed')['pixel_hash'];
    expect(typeof a === 'string' && typeof b === 'string', `frame ${n}: both drawings have a pixel hash`).toBe(true);
    if (a !== b) failures.push(`frame ${n}: the pixels at scale 0 (${String(a)}) differ from the frame with the part removed (${String(b)})`);
  }
  expect(instances(frameAt(frames, GROWN, 'the growing part'), `frame ${GROWN}`), `frame ${GROWN}, at full scale, has the part in its top level`).toContain('part');
  const raised = arr(grown!['device_errors'], 'the device errors the run raised').filter((e) => e !== null);
  if (raised.length) failures.push(`the device raised ${shown(raised)}`);
  return failures;
}

describe(`${AC[10]} a part at scale 0 never reaches a build`, () => {
  it(`${AC[10]} a part growing from scale 0 to 1 over 0.5 s: frames at scale 0 have no instance for it, equal the frame with it removed, count no non-finite value, and the device raises nothing`, () => {
    requireMetal();
    none(zeroScaleFailures(), 'the zero-scale part');
  }, TIMEOUT);

  it(`${AC[10]} the planted builder that keeps the zero-scale instance fails the instance-list check, naming the part`, () => {
    requireMetal();
    failsNaming(zeroScaleFailures('keeps_zero_scale_instance'), ['instance of part'], 'keeps_zero_scale_instance');
  }, TIMEOUT);
});
