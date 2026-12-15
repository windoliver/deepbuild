import { describe, expect, it } from 'vitest';
import { AC, BONES, LAYER_STOMP, LAYER_WALK, LAYER_WAVE, LEGS, TIMEOUT, accepted, apart, bytesOf, evalAll, film, fl, frames, none, poseFailures, poseOf, reference, secs, useMotion } from './helpers.ts';

const motion = useMotion();
const T = fl(1.75);
const PLAY = frames(24, 43);
const stack = film('three-layers', [LAYER_WALK(), LAYER_WAVE(), LAYER_STOMP()]);

describe(`${AC.seek} a 3-layer stack seeks as it plays and matches the f64 reference blend`, () => {
  it(`${AC.seek} direct seek to t = 1.75 s and play from 0 give the same bone transforms, within 1e-5 of the reference`, () => {
    expect(PLAY[PLAY.length - 1], 'the play ends on 1.75 s').toBe(T);
    const [played, sought] = evalAll(motion.bin(), [{ doc: stack, times: PLAY }, { doc: stack, times: [T] }]);
    const play = accepted(played!, PLAY, 'the play from 0'); const seek = accepted(sought!, [T], 'the seek to 1.75 s');
    const last = play[play.length - 1]!;
    const differ = BONES.flatMap((b) => (bytesOf(seek[0]!, b) === bytesOf(last, b) ? [] : [`${b}: the seek reads ${bytesOf(seek[0]!, b)}, the play ${bytesOf(last, b)}`]));
    none(differ, 'the seek and the play at 1.75 s, byte for byte');
    none(poseFailures(seek[0]!, reference(1.75, { walk: true, wave: true }), 1e-5, 'the seek to 1.75 s'), 'the seek against the reference blend');
    none(play.flatMap((f) => poseFailures(f, reference(secs(f.t), { walk: true, wave: true }), 1e-5, 'the play')), 'every played frame against the reference blend');
  }, TIMEOUT);

  it(`${AC.seek} the wave's mask keeps its leg keys off the leg bones, which carry the walk alone`, () => {
    const leak = reference(1.75, { walk: true, wave: true, leak: true }); const walk = reference(1.75, { walk: true, wave: false });
    LEGS.forEach((b) => expect(apart(leak[b], walk[b]), `the wave's ${b} keys move ${b} at 1.75 s when unmasked`).toBeGreaterThan(1e-2));
    const [sought] = evalAll(motion.bin(), [{ doc: stack, times: [T] }]);
    const seek = accepted(sought!, [T], 'the seek to 1.75 s');
    none(poseFailures(seek[0]!, walk, 1e-5, 'the leg under the masked wave', LEGS), 'the leg bones against the walk alone');
    const arm = poseOf(seek[0]!, 'arm_r'); const armWalk = walk.arm_r;
    expect(apart(arm, armWalk), `the wave turns arm_r at 1.75 s: ${JSON.stringify(arm)}`).toBeGreaterThan(1e-2);
  }, TIMEOUT);
});
