import { describe, it } from 'vitest';
import { AC, BONES, LAYER_STOMP, LAYER_WALK, LAYER_WAVE, TIMEOUT, accepted, bytesOf, evalAll, film, frames, none, poseFailures, reference, secs, useMotion, type Frame } from './helpers.ts';

const motion = useMotion();
const TIMES = frames(30, 120);

function sameBytes(a: Frame[], b: Frame[], what: string): string[] {
  return a.flatMap((f, i) => BONES.flatMap((bone) => {
    const x = bytesOf(f, bone); const y = bytesOf(b[i]!, bone);
    return x === y ? [] : [`${what}: at ${f.t} flicks ${bone} reads ${x} against ${y}`];
  }));
}

describe(`${AC.muted} a muted layer changes no byte, and solo evaluates its layer alone`, () => {
  it(`${AC.muted} removing the muted third layer gives byte-identical bone transforms across 120 sampled frames`, () => {
    const [kept, removed] = evalAll(motion.bin(), [
      { doc: film('muted-kept', [LAYER_WALK(), LAYER_WAVE(), LAYER_STOMP()]), times: TIMES },
      { doc: film('muted-removed', [LAYER_WALK(), LAYER_WAVE()]), times: TIMES },
    ]);
    const a = accepted(kept!, TIMES, 'the stack with its muted layer'); const b = accepted(removed!, TIMES, 'the stack without it');
    none(sameBytes(a, b, 'with the muted layer against without'), 'the bone transforms, byte for byte');
    none(a.flatMap((f) => poseFailures(f, reference(secs(f.t), { walk: true, wave: true }), 1e-5, 'with the muted layer')), 'the stack against the reference blend');
  }, TIMEOUT);

  it(`${AC.muted} solo: true on layer 2 evaluates layer 2 alone`, () => {
    const [solo, alone] = evalAll(motion.bin(), [
      { doc: film('wave-solo', [LAYER_WALK(), LAYER_WAVE({ solo: true }), LAYER_STOMP()]), times: TIMES },
      { doc: film('wave-alone', [LAYER_WAVE()]), times: TIMES },
    ]);
    const a = accepted(solo!, TIMES, 'the stack with layer 2 solo'); const b = accepted(alone!, TIMES, 'layer 2 alone');
    none(sameBytes(a, b, 'layer 2 solo against layer 2 alone'), 'the bone transforms, byte for byte');
    none(a.flatMap((f) => poseFailures(f, reference(secs(f.t), { walk: false, wave: true }), 1e-5, 'layer 2 solo')), 'the solo against layer 2 alone over the bind pose');
  }, TIMEOUT);
});
