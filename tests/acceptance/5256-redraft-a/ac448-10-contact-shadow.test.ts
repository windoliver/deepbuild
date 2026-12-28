import { describe, it } from 'vitest';
import {
  CRITERION, DARK_SKY, type GpuPlanted, type JsonObject, type Pinhole, type V3, box, cameraOf, cascadeTexelOf, failsNaming, greenAt, inFrame, linearOf, matte,
  none, only, requireMetal, runGpu, sessionDoc, sun, toward, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const CONTACT = { length: 0.3, samples: 16 };
const TEXEL = 0.05;
const EDGE: Pinhole = { position: [0.25, 0.08, -0.05], target: [0, 0, -0.05], fov: 60, size: [1280, 720] };
const OPEN: Pinhole = { position: [6, 2.8, -1], target: [0, 0, -1], fov: 60, size: [480, 320] };

function cubeDoc(id: string, cam: Pinhole, opts: { cube: boolean; contact: boolean; sunShadow: JsonObject }): JsonObject {
  return sessionDoc(id, cam.size, {
    cam: cameraOf(cam), sky: DARK_SKY, white: matte(1),
    floor: box([30, 0.2, 30], [0, -0.1, 0], { material: 'white' }),
    ...(opts.cube ? { cube: box([0.02, 0.02, 0.02], [0, 0.01, 0], { material: 'white' }) } : {}),
    sun: sun(10_000, toward(30), { shadow: true, ...opts.sunShadow }),
  }, opts.contact ? { light_policy: { contact: CONTACT } } : {});
}

function baseEdgeFailures(): string[] {
  const out = dir();
  const probeDoc = writeJson(out, 'probe', cubeDoc('edge-probe', EDGE, { cube: true, contact: false, sunShadow: { cascades: 1, shadow_far: 40 } }));
  const [probe] = runGpu(bin(), out, [view3dCall({ doc: probeDoc, size: EDGE.size, cascades: true })]);
  const sunShadow = { cascades: 1, shadow_far: (40 * TEXEL) / cascadeTexelOf(probe!, 'the cascade at shadow_far 40') };
  const shot = (name: string, cube: boolean, contact: boolean): JsonObject =>
    view3dCall({ doc: writeJson(out, name, cubeDoc(name, EDGE, { cube, contact, sunShadow })), size: EDGE.size, targets: ['linear'], cascades: true });
  const replies = runGpu(bin(), out, [shot('edge-on', true, true), shot('edge-off', true, false), shot('edge-bare', false, false)]);
  const failures: string[] = [];
  const texel = cascadeTexelOf(replies[0]!, 'the base edge view');
  if (Math.abs(texel - TEXEL) > 0.1 * TEXEL) failures.push(`the cube's cascade texel is ${texel.toFixed(4)} m, not 5 cm`);
  const [on, off, bare] = replies.map((r, i) => linearOf(out, only(r, `base edge call ${i}`), EDGE.size, `base edge call ${i}`));
  for (let x = -0.008; x <= 0.008; x += 0.002) for (let z = -0.0195; z <= -0.0115; z += 0.001) {
    const p: V3 = [x, 0, z];
    const free = greenAt(bare!, EDGE, p);
    const withContact = greenAt(on!, EDGE, p) / free; const without = greenAt(off!, EDGE, p) / free;
    const at = `(${x.toFixed(3)}, ${z.toFixed(4)})`;
    if (!(withContact <= 0.1)) failures.push(`the floor at ${at}, within 1 cm of the cube's shadowed base edge, reads ${(withContact * 100).toFixed(1)}% of its unshadowed radiance with contact on, not at most 10%`);
    if (!(without >= 0.5)) failures.push(`the floor at ${at} reads ${(without * 100).toFixed(1)}% of its unshadowed radiance with contact off, not at least 50%`);
  }
  return failures;
}

function openFloorFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const shot = (name: string, contact: boolean): JsonObject =>
    view3dCall({ doc: writeJson(out, name, cubeDoc(name, OPEN, { cube: true, contact, sunShadow: {} })), size: OPEN.size, targets: ['linear'] });
  const [on, off] = runGpu(bin(), out, [shot('open-on', true), shot('open-off', false)], planted)
    .map((r, i) => linearOf(out, only(r, `open floor call ${i}`), OPEN.size, `open floor call ${i}`));
  const failures: string[] = [];
  let read = 0;
  for (let x = -2; x <= 2.001; x += 0.1) for (let z = -3; z <= 1.001; z += 0.1) {
    const p: V3 = [x, 0, z];
    if (Math.hypot(x, z) < 0.35 || !inFrame(OPEN, p)) continue;
    read++;
    const a = greenAt(on!, OPEN, p); const b = greenAt(off!, OPEN, p);
    if (!(Math.abs(a - b) <= 0.005 * b)) failures.push(`the open floor at (${x.toFixed(1)}, ${z.toFixed(1)}), over 0.3 m along the light from the cube, reads ${a} with contact on against ${b} off, more than 0.5% apart`);
  }
  if (read < 200) failures.push(`only ${read} open floor points fall in the view, not at least 200`);
  return failures;
}

describe(`${CRITERION} a contact shadow keeps #448's AC10: it grounds the 2 cm cube and never shadows the open floor it marches from`, () => {
  it(`${CRITERION} with 5 cm cascade texels the floor within 1 cm of the cube's shadowed base edge reads at most 10% of unshadowed with contact on and at least 50% without`, () => {
    requireMetal();
    none(baseEdgeFailures(), 'the contact shadow at the cube\'s base edge');
  }, 3_600_000);

  it(`${CRITERION} the open floor more than 0.3 m along the light from the cube, seen at 25° with pixels about 4 cm across, reads unchanged within 0.5% with contact on`, () => {
    requireMetal();
    none(openFloorFailures(), 'the open floor with a contact shadow');
  }, 3_600_000);

  it(`${CRITERION} a contact march that counts the receiver's own depth fails naming the open floor`, () => {
    requireMetal();
    failsNaming(openFloorFailures('contact_counts_receiver'), ['the open floor at'], '--planted contact_counts_receiver');
  }, 3_600_000);
});
