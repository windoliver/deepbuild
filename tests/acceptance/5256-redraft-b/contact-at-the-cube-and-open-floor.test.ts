import { describe, it } from 'vitest';
import {
  CRITERION, DARK_SKY, type GpuPlanted, type JsonObject, type Pinhole, type V3, box, cameraOf, cascadeTexel, failsNaming, greenAt, linearImage, matte,
  none, requireMetal, runGpu, sessionDoc, sun, toward, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const NEAR: Pinhole = { position: [0.25, 0.08, -0.05], target: [0, 0, -0.05], fov: 60, size: [1280, 720] };
const FAR: Pinhole = { position: [0.25, 0.1, -0.42], target: [0, 0, -0.42], fov: 60, size: [1280, 720] };
const WIDE: Pinhole = { position: [0, 10 * Math.sin((25 * Math.PI) / 180), -6 + 10 * Math.cos((25 * Math.PI) / 180)], target: [0, 0, -6], fov: 60, size: [480, 320] };
const TEXEL = 0.05;
const CONTACT = { length: 0.3, samples: 16 };

function cubeDoc(id: string, cam: Pinhole, opts: { cube: boolean; contact: boolean; shadowFar: number }): JsonObject {
  return sessionDoc(id, cam.size, {
    cam: cameraOf(cam), sky: DARK_SKY, white: matte(1),
    floor: box([40, 0.2, 40], [0, -0.1, 0], { material: 'white' }),
    ...(opts.cube ? { cube: box([0.02, 0.02, 0.02], [0, 0.01, 0], { material: 'white' }) } : {}),
    sun: sun(10_000, toward(30), { shadow: true, cascades: 1, shadow_far: opts.shadowFar }),
  }, opts.contact ? { light_policy: { contact: CONTACT } } : {});
}

function contactFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const [probe] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'probe', cubeDoc('contact-probe', NEAR, { cube: true, contact: false, shadowFar: 40 })), size: NEAR.size, cascades: true })], planted);
  const shadowFar = (40 * TEXEL) / cascadeTexel(probe!, 'the cascade at shadow_far 40');
  const shot = (name: string, cam: Pinhole, cube: boolean, contact: boolean): JsonObject =>
    view3dCall({ doc: writeJson(out, name, cubeDoc(name, cam, { cube, contact, shadowFar })), size: cam.size, targets: ['linear'], cascades: true });
  const replies = runGpu(bin(), out, [
    shot('near-on', NEAR, true, true), shot('near-bare', NEAR, false, false),
    shot('far-on', FAR, true, true), shot('far-off', FAR, true, false),
    shot('wide-on', WIDE, true, true), shot('wide-off', WIDE, true, false),
  ], planted);
  const failures: string[] = [];
  const texel = cascadeTexel(replies[0]!, 'the contact view');
  if (Math.abs(texel - TEXEL) > 0.1 * TEXEL) failures.push(`the cube's cascade texel is ${texel.toFixed(4)} m, not 5 cm`);
  const [on, bare, farOn, farOff, wideOn, wideOff] = replies.map((r, i) => linearImage(out, r, i < 4 ? NEAR.size : WIDE.size, `contact call ${i}`));
  for (let x = -0.008; x <= 0.008; x += 0.002) for (let z = -0.0195; z <= -0.0115; z += 0.001) {
    const p: V3 = [x, 0, z];
    const ratio = greenAt(on!, NEAR, p) / greenAt(bare!, NEAR, p);
    if (!(ratio <= 0.1)) failures.push(`the floor at (${x.toFixed(3)}, ${z.toFixed(4)}), within 1 cm of the 2 cm cube's shadowed base edge, reads ${(ratio * 100).toFixed(1)}% of its unshadowed radiance with contact on, not at most 10%`);
  }
  const unchanged = (where: string, a: number, b: number): void => {
    if (!(Math.abs(a - b) <= 0.005 * b)) failures.push(`the open floor ${where}, over 0.3 m along the light from the cube, reads ${a} with contact on against ${b} off, more than 0.5% apart`);
  };
  for (let x = -0.1; x <= 0.1; x += 0.02) for (let z = -0.5; z <= -0.35; z += 0.015) {
    const p: V3 = [x, 0, z];
    unchanged(`at (${x.toFixed(2)}, ${z.toFixed(3)}) seen from 0.27 m`, greenAt(farOn!, FAR, p), greenAt(farOff!, FAR, p));
  }
  for (let x = -2; x <= 2; x += 0.5) for (let z = -8; z <= -4; z += 0.5) {
    const p: V3 = [x, 0, z];
    unchanged(`at (${x.toFixed(1)}, ${z.toFixed(1)}) seen at 25° from 10 m`, greenAt(wideOn!, WIDE, p), greenAt(wideOff!, WIDE, p));
  }
  return failures;
}

describe(`${CRITERION} #448's AC10 holds with a contact shadow on`, () => {
  it(`${CRITERION} a 2 cm cube under a 30° sun with 5 cm cascade texels: the floor within 1 cm of its shadowed base edge at most 10% of unshadowed with contact on, and the open floor over 0.3 m along the light unchanged within 0.5%, near and seen at 25° from 10 m`, () => {
    requireMetal();
    none(contactFailures(), 'contact shadows at the cube and on the open floor');
  }, 3_600_000);

  it(`${CRITERION} a contact march that counts the receiver's own depth darkens the open floor seen at 25°`, () => {
    requireMetal();
    failsNaming(contactFailures('contact_counts_receiver'), ['seen at 25° from 10 m'], '--planted contact_counts_receiver');
  }, 3_600_000);
});
