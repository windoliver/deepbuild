import { describe, it } from 'vitest';
import {
  AC, DARK_SKY, type JsonObject, type Pinhole, type V3, arr, box, cameraOf, frameAt, framesOf, greenAt, hashOf, linearChannel, linearOf, load, matte, median,
  none, num, obj, only, requireMetal, runGpu, sessionDoc, sun, toward, useDir, useGpu, view3dCall, writeJson,
} from '../448/helpers.ts';

const ID = AC[10];
const bin = useGpu();
const dir = useDir();
const NEAR: Pinhole = { position: [0.25, 0.08, -0.05], target: [0, 0, -0.05], fov: 60, size: [1280, 720] };
const FAR: Pinhole = { position: [0.25, 0.1, -0.42], target: [0, 0, -0.42], fov: 60, size: [1280, 720] };
const HD: [number, number] = [1920, 1080];
const TEXEL = 0.05;
const CONTACT = { length: 0.3, samples: 16 };

function cubeDoc(id: string, cam: Pinhole, opts: { cube: boolean; contact: boolean; shadowFar: number; size?: [number, number]; drift?: boolean }): JsonObject {
  return sessionDoc(id, opts.size ?? cam.size, {
    cam: cameraOf(cam), sky: DARK_SKY, white: matte(1),
    floor: box([4, 0.2, 4], [0, -0.1, 0], { material: 'white' }),
    ...(opts.cube ? { cube: box([0.02, 0.02, 0.02], [0, 0.01, 0], { material: 'white' }) } : {}),
    sun: sun(10_000, toward(30), { shadow: true, cascades: 1, shadow_far: opts.shadowFar }),
  }, {
    light_policy: opts.contact ? { contact: CONTACT } : {},
    ...(opts.drift ? { channels: { drift: linearChannel('items/cam/params/position/0', 0.25, 0.3, 4) } } : {}),
  });
}
function texelOf(reply: JsonObject, what: string): number {
  const f = only(reply, what);
  return num(obj(arr(obj(f.raw['cascades'], `${what}: cascades`)['maps'], `${what}: cascades.maps`)[0], `${what}: cascade 0`)['texel_m'], `${what}: cascade 0's texel_m`);
}

function contactFailures(): string[] {
  const out = dir();
  const [probe] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'probe', cubeDoc('contact-probe', NEAR, { cube: true, contact: false, shadowFar: 40 })), size: NEAR.size, cascades: true })]);
  const shadowFar = (40 * TEXEL) / texelOf(probe!, 'the cascade at shadow_far 40');
  const shot = (name: string, cam: Pinhole, cube: boolean, contact: boolean): JsonObject =>
    view3dCall({ doc: writeJson(out, name, cubeDoc(name, cam, { cube, contact, shadowFar })), size: cam.size, targets: ['linear'], cascades: true });
  const replies = runGpu(bin(), out, [
    shot('near-on', NEAR, true, true), shot('near-off', NEAR, true, false), shot('near-bare', NEAR, false, false),
    shot('far-on', FAR, true, true), shot('far-off', FAR, true, false),
  ]);
  const failures: string[] = [];
  const texel = texelOf(replies[0]!, 'the contact view');
  if (Math.abs(texel - TEXEL) > 0.1 * TEXEL) failures.push(`the cube's cascade texel is ${texel.toFixed(4)} m, not 5 cm`);
  const [on, off, bare, farOn, farOff] = replies.map((r, i) => linearOf(out, only(r, `contact call ${i}`), [1280, 720], `contact call ${i}`));
  for (let x = -0.008; x <= 0.008; x += 0.002) for (let z = -0.0195; z <= -0.0115; z += 0.001) {
    const p: V3 = [x, 0, z];
    const free = greenAt(bare!, NEAR, p);
    const withContact = greenAt(on!, NEAR, p) / free; const without = greenAt(off!, NEAR, p) / free;
    const at = `(${x.toFixed(3)}, ${z.toFixed(4)})`;
    if (!(withContact <= 0.1)) failures.push(`the floor at ${at}, within 1 cm of the cube's shadowed base edge, reads ${(withContact * 100).toFixed(1)}% of its unshadowed radiance with contact on, not at most 10%`);
    if (!(without >= 0.5)) failures.push(`the floor at ${at} reads ${(without * 100).toFixed(1)}% of its unshadowed radiance with contact off, not at least 50%`);
  }
  for (let x = -0.1; x <= 0.1; x += 0.02) for (let z = -0.5; z <= -0.35; z += 0.015) {
    const p: V3 = [x, 0, z];
    const a = greenAt(farOn!, FAR, p); const b = greenAt(farOff!, FAR, p);
    if (!(Math.abs(a - b) <= 0.005 * b)) failures.push(`the floor at (${x.toFixed(2)}, ${z.toFixed(3)}), over 0.3 m along the light from the cube, reads ${a} with contact on against ${b} off, more than 0.5% apart`);
  }
  return failures;
}

function seekAndCostFailures(): string[] {
  const out = dir();
  const [probe] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'probe', cubeDoc('contact-probe', NEAR, { cube: true, contact: false, shadowFar: 40 })), size: NEAR.size, cascades: true })]);
  const shadowFar = (40 * TEXEL) / texelOf(probe!, 'the cascade at shadow_far 40');
  const moving = (name: string, contact: boolean, size: [number, number]): string => writeJson(out, name, cubeDoc(name, NEAR, { cube: true, contact, shadowFar, size, drift: true }));
  const onDoc = moving('seek', true, NEAR.size);
  const [played, sought] = runGpu(bin(), out, [
    view3dCall({ doc: onDoc, size: NEAR.size, fps: 2, from: 0, frames: 5, capture: [4] }),
    view3dCall({ doc: onDoc, size: NEAR.size, fps: 2, from: 4, frames: 1, capture: [4] }),
  ]);
  const failures: string[] = [];
  const p = hashOf(frameAt(framesOf(played!, 'played'), 4, 'played'), 'played'); const s = hashOf(frameAt(framesOf(sought!, 'sought'), 4, 'sought'), 'sought');
  if (p !== s) failures.push(`frame 4 with contact shadows played (${p}) differs from it sought (${s})`);
  const [withC, withoutC] = runGpu(bin(), out, [
    view3dCall({ doc: moving('hd-on', true, HD), size: HD, fps: 2, frames: 8, capture: [7], timings: true }),
    view3dCall({ doc: moving('hd-off', false, HD), size: HD, fps: 2, frames: 8, capture: [7], timings: true }),
  ]);
  const ms = (r: JsonObject, what: string): number => median(framesOf(r, what).filter((f) => f.frame >= 2).map((f) => f.gpu_ms ?? Infinity));
  const extra = ms(withC!, 'contact on') - ms(withoutC!, 'contact off');
  console.log(`${ID}: contact shadows add ${extra.toFixed(3)} ms of GPU at 1080p at load ${load()}`);
  if (!(extra < 0.4)) failures.push(`contact shadows add ${extra.toFixed(3)} ms of GPU at 1080p, not under 0.4`);
  return failures;
}

describe(`${ID} contact shadows ground a small caster the cascade can't resolve, against the same light_policy without contact`, () => {
  it(`${ID} a 2 cm cube under a 30° sun with 5 cm cascade texels: the floor within 1 cm of its shadowed base edge at most 10% of unshadowed with contact, at least 50% without, and unchanged within 0.5% over 0.3 m along the light`, () => {
    requireMetal();
    none(contactFailures(), 'contact shadows at the cube');
  }, 3_600_000);

  it(`${ID} contact shadows seek as they play and add under 0.4 ms of GPU at 1080p`, () => {
    requireMetal();
    none(seekAndCostFailures(), 'contact shadows over time');
  }, 3_600_000);
});
