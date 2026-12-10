import { describe, it } from 'vitest';
import {
  CONTACT, CRITERIA, DARK_SKY, LUX_LOOK, type GpuPlanted, type JsonObject, type Pinhole, type V3, arr, box, cameraOf, failsNaming, greenAt, linearOf, matte, none,
  num, obj, only, requireMetal, runGpu, sessionDoc, sun, toward, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const NEAR: Pinhole = { position: [0.25, 0.08, -0.05], target: [0, 0, -0.05], fov: 60, size: [1280, 720] };
const FAR: Pinhole = { position: [0.25, 0.1, -0.42], target: [0, 0, -0.42], fov: 60, size: [1280, 720] };
const TEXEL = 0.05;

function cubeDoc(id: string, cam: Pinhole, opts: { cube: boolean; contact: boolean; shadowFar: number }): JsonObject {
  return sessionDoc(id, cam.size, {
    cam: cameraOf(cam), sky: DARK_SKY, white: matte(1),
    floor: box([4, 0.2, 4], [0, -0.1, 0], { material: 'white' }),
    ...(opts.cube ? { cube: box([0.02, 0.02, 0.02], [0, 0.01, 0], { material: 'white' }) } : {}),
    sun: sun(10_000, toward(30), { shadow: true, cascades: 1, shadow_far: opts.shadowFar }),
  }, opts.contact ? { light_policy: { contact: CONTACT } } : {});
}
function texelOf(reply: JsonObject, what: string): number {
  const f = only(reply, what);
  return num(obj(arr(obj(f.raw['cascades'], `${what}: cascades`)['maps'], `${what}: cascades.maps`)[0], `${what}: cascade 0`)['texel_m'], `${what}: cascade 0's texel_m`);
}

function cubeProblems(planted?: GpuPlanted): string[] {
  const out = dir();
  const [probe] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'probe', cubeDoc('contact-probe', NEAR, { cube: true, contact: false, shadowFar: 40 })), look: LUX_LOOK, size: NEAR.size, cascades: true })], planted);
  const shadowFar = (40 * TEXEL) / texelOf(probe!, 'the cascade at shadow_far 40');
  const shot = (name: string, cam: Pinhole, cube: boolean, contact: boolean): JsonObject =>
    view3dCall({ doc: writeJson(out, name, cubeDoc(name, cam, { cube, contact, shadowFar })), look: LUX_LOOK, size: cam.size, targets: ['linear'], cascades: true });
  const replies = runGpu(bin(), out, [
    shot('near-on', NEAR, true, true), shot('near-bare', NEAR, false, false), shot('far-on', FAR, true, true), shot('far-off', FAR, true, false),
  ], planted);
  const problems: string[] = [];
  const texel = texelOf(replies[0]!, 'the contact view');
  if (Math.abs(texel - TEXEL) > 0.1 * TEXEL) problems.push(`the cube's cascade texel is ${texel.toFixed(4)} m, not 5 cm`);
  const [on, bare, farOn, farOff] = replies.map((r, i) => linearOf(out, only(r, `cube call ${i}`), NEAR.size, `cube call ${i}`));
  for (let x = -0.008; x <= 0.008; x += 0.002) for (let z = -0.0195; z <= -0.0115; z += 0.001) {
    const p: V3 = [x, 0, z];
    const share = greenAt(on!, NEAR, p) / greenAt(bare!, NEAR, p);
    if (!(share <= 0.1)) problems.push(`the floor at (${x.toFixed(3)}, ${z.toFixed(4)}), within 1 cm of the cube's shadowed base edge, reads ${(share * 100).toFixed(1)}% of its unshadowed radiance with contact on, not at most 10%`);
  }
  for (let x = -0.1; x <= 0.1; x += 0.02) for (let z = -0.5; z <= -0.35; z += 0.015) {
    const p: V3 = [x, 0, z];
    const a = greenAt(farOn!, FAR, p); const b = greenAt(farOff!, FAR, p);
    if (!(Math.abs(a - b) <= 0.005 * b)) problems.push(`the open floor at (${x.toFixed(2)}, ${z.toFixed(3)}), over 0.3 m along the light from the cube, reads ${a} with contact on against ${b} off, more than 0.5% apart`);
  }
  return problems;
}

describe(`${CRITERIA.cube} contact shadows still ground #448 AC10's 2 cm cube and leave the open floor alone`, () => {
  it(`${CRITERIA.cube} a 2 cm cube under a 30° sun with 5 cm cascade texels: the floor within 1 cm of its shadowed base edge at most 10% of unshadowed with contact on, and the open floor over 0.3 m along the light unchanged within 0.5%`, () => {
    requireMetal();
    none(cubeProblems(), 'contact shadows at the cube');
  }, 3_600_000);

  it(`${CRITERIA.cube} a planted contact march that counts the receiver's own depth darkens the open floor over 0.3 m along the light`, () => {
    requireMetal();
    failsNaming(cubeProblems('contact_counts_receiver'), ['the open floor'], 'the planted contact_counts_receiver');
  }, 3_600_000);
});
