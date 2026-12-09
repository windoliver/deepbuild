import { describe, expect, it } from 'vitest';
import { AC, FLICKS, TIMEOUT, accepted, bone, evalAll, film, fl, frames, layer, none, poseOf, quatDistance, quatOf, slerp, useMotion, type Frame, type JsonObject, type Quat } from './helpers.ts';

const motion = useMotion();

const Z: [number, number, number] = [0, 0, 1];
const STRIP = (x: [number, number], deg: [number, number]): JsonObject => ({
  slots: { arm: { type: 'rect@1', required: true } },
  channels: {
    'arm-x': { target: 'slot:arm/at/pos/0', type: 'f32', keys: { k00: { t: '0s', value: x[0], interp: 'linear' }, k01: { t: '1s', value: x[1], interp: 'linear' } } },
    'arm-quat': { target: 'slot:arm/params/quat', type: 'quat', keys: { k00: { t: '0s', value: quatOf(Z, deg[0]), interp: 'linear' }, k01: { t: '1s', value: quatOf(Z, deg[1]), interp: 'linear' } } },
  },
});
const REACH = { x: [50, 60] as [number, number], deg: [10, 50] as [number, number] };
const REST = { x: [100, 110] as [number, number], deg: [90, 120] as [number, number] };
const doc = film('two-strips', [layer('strips', 'a0', {
  blend: 'replace',
  placements: [{ clip: 'reach', slots: { arm: 'arm_r' }, start: '0s' }, { clip: 'rest', slots: { arm: 'arm_r' }, start: '1s' }],
})], { reach: STRIP(REACH.x, REACH.deg), rest: STRIP(REST.x, REST.deg) }, [bone('arm_r', [20, 150, 0])]);

function strip(s: number): { x: number; quat: Quat } {
  const [def, u] = s < 1 ? [REACH, s] : [REST, s - 1];
  return { x: def.x[0] + (def.x[1] - def.x[0]) * u, quat: slerp(quatOf(Z, def.deg[0]), quatOf(Z, def.deg[1]), u) };
}
function off(f: Frame): string[] {
  const got = poseOf(f, 'arm_r'); const want = strip(f.t / FLICKS);
  const dx = Math.abs(got.pos[0] - want.x); const dq = quatDistance(got.quat, want.quat);
  return dx <= 1e-5 && dq <= 1e-5 ? [] : [`at ${f.t} flicks arm_r reads x ${got.pos[0]} quat ${JSON.stringify(got.quat)}; the one active strip gives x ${want.x} quat ${JSON.stringify(want.quat)}`];
}

describe(`${AC.strips} two adjacent strips on one layer meet at the boundary flick`, () => {
  it(`${AC.strips} at the exact boundary flick only the second strip writes: no double blend, no gap`, () => {
    const B = fl(1);
    const times = [B - 1, B, B + 1];
    const [answer] = evalAll(motion.bin(), [{ doc, times }]);
    const f = accepted(answer!, times, 'the two strips at the boundary');
    const at = poseOf(f[1]!, 'arm_r');
    expect(at.pos[0], `at the boundary flick arm_r's x is the second strip's first key, 100: ${JSON.stringify(at)}`).toBe(REST.x[0]);
    expect(quatDistance(at.quat, quatOf(Z, REST.deg[0])), `at the boundary flick arm_r turns 90° about z: ${JSON.stringify(at.quat)}`).toBeLessThanOrEqual(1e-5);
    none(f.flatMap(off), 'one flick either side and on the boundary, against the one active strip');
  }, TIMEOUT);

  it(`${AC.strips} every frame of the two strips reads exactly one strip, the boundary frame included`, () => {
    const times = frames(24, 48);
    expect(times.includes(fl(1)), 'frame 24 lands on the boundary').toBe(true);
    const [answer] = evalAll(motion.bin(), [{ doc, times }]);
    none(accepted(answer!, times, 'the two strips at 24 fps').flatMap(off), 'each frame against the one active strip');
  }, TIMEOUT);
});
