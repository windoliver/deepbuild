import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BONES, LAYER_STOMP, LAYER_WALK, LAYER_WAVE, LEGS, TIMEOUT, accepted, apart, bytesOf, evalAll, film, fl, frames, none, poseFailures, poseOf, reference, secs, useMotion, type Bone, type Frame, type JsonObject } from './helpers.ts';

const CRITERION = 'Planted: an evaluator that blends a muted layer at epsilon weight fails criterion 2, and one that skips bone-mask filtering leaks arm motion onto leg bones in criterion 1.';
const PLANTED = `#3965.${createHash('sha256').update(CRITERION.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;

const motion = useMotion();
const TIMES = frames(30, 120);
const T = fl(1.75);
const MASKED: readonly Bone[] = ['spine', 'arm_l', 'arm_r'];

function sameBytes(a: Frame[], b: Frame[], bones: readonly Bone[], what: string): string[] {
  return a.flatMap((f, i) => bones.flatMap((bone) => {
    const x = bytesOf(f, bone); const y = bytesOf(b[i]!, bone);
    return x === y ? [] : [`${what}: at ${f.t} flicks ${bone} reads ${x} against ${y}`];
  }));
}

const unmute = (l: JsonObject): JsonObject => ({ ...l, params: { ...(l['params'] as JsonObject), mute: false } });
const farthest = (a: Frame[], b: Frame[], bone: Bone): number => Math.max(...a.map((f, i) => apart(poseOf(f, bone), poseOf(b[i]!, bone))));

describe(`${PLANTED} the planted wrong evaluators fail: a muted layer at epsilon weight, and a mask left unfiltered`, () => {
  it(`${PLANTED} a muted replace layer turning every bone 90 degrees changes no bone byte over 120 sampled frames, though unmuted it moves every bone`, () => {
    const [muted, removed, unmuted] = evalAll(motion.bin(), [
      { doc: film('planted-muted', [LAYER_WALK(), LAYER_WAVE(), LAYER_STOMP()]), times: TIMES },
      { doc: film('planted-removed', [LAYER_WALK(), LAYER_WAVE()]), times: TIMES },
      { doc: film('planted-unmuted', [LAYER_WALK(), LAYER_WAVE(), unmute(LAYER_STOMP())]), times: TIMES },
    ]);
    const a = accepted(muted!, TIMES, 'the stack with its muted layer');
    const b = accepted(removed!, TIMES, 'the stack without it');
    const c = accepted(unmuted!, TIMES, 'the stack with that layer unmuted');
    BONES.forEach((bone) => expect(Math.min(...c.map((f, i) => apart(poseOf(f, bone), poseOf(b[i]!, bone)))), `the unmuted layer moves ${bone} on every frame`).toBeGreaterThan(1e-2));
    none(sameBytes(a, b, BONES, 'with the muted layer against without'), 'every bone transform, byte for byte');
    none(a.flatMap((f) => poseFailures(f, reference(secs(f.t), { walk: true, wave: true }), 1e-5, 'with the muted layer')), 'the stack against the reference blend');
  }, TIMEOUT);

  it(`${PLANTED} an additive layer masked to spine/arms whose clip keys the legs leaves the leg bones as the layers below give them, byte for byte, while the masked bones move`, () => {
    const [waved, walked, sought, walkSought] = evalAll(motion.bin(), [
      { doc: film('planted-masked', [LAYER_WALK(), LAYER_WAVE()]), times: TIMES },
      { doc: film('planted-walk', [LAYER_WALK()]), times: TIMES },
      { doc: film('planted-stack', [LAYER_WALK(), LAYER_WAVE(), LAYER_STOMP()]), times: [T] },
      { doc: film('planted-walk', [LAYER_WALK()]), times: [T] },
    ]);
    const a = accepted(waved!, TIMES, 'walk under the masked wave');
    const b = accepted(walked!, TIMES, 'the walk alone');
    const s = accepted(sought!, [T], 'the 3-layer stack at 1.75 s');
    const w = accepted(walkSought!, [T], 'the walk alone at 1.75 s');
    MASKED.forEach((bone) => expect(farthest(a, b, bone), `the masked wave moves ${bone}`).toBeGreaterThan(1e-2));
    LEGS.forEach((bone) => expect(Math.max(...TIMES.map((t) => apart(reference(secs(t), { walk: true, wave: true, leak: true })[bone], reference(secs(t), { walk: true, wave: false })[bone]))), `the wave's ${bone} keys would move ${bone} unmasked`).toBeGreaterThan(1e-2));
    none(sameBytes(a, b, LEGS, 'the leg under the masked wave against the walk alone'), 'the leg bone transforms, byte for byte');
    none(sameBytes(s, w, LEGS, 'the leg in the 3-layer stack at 1.75 s against the walk alone'), 'the leg bone transforms at 1.75 s, byte for byte');
    none(a.flatMap((f) => poseFailures(f, reference(secs(f.t), { walk: true, wave: true }), 1e-5, 'walk under the masked wave', MASKED)), 'the masked bones against the reference blend');
  }, TIMEOUT);
});
