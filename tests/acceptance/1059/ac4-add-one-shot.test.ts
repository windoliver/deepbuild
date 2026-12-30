import { describe, it } from 'vitest';
import { AC, TIMEOUT, drawnScene, none, playRun, spineAboutX, statesCall, useBin, useDir } from './helpers.ts';
import { stillLean } from './programs.ts';
import { statesRigGlb } from './rig.ts';

const STEP = 415;

describe(`${AC[4]} a blend: add one-shot over a state that turns the spine 20° about x`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[4]} the one-shot holding the spine at 0° on its first frame and 10° from 0.1 s on evaluates the spine at 30° within 1e-4° at step 415; a mixer that divides by the total weight fails, naming the bone`, () => {
    const d = drawnScene(dir(), statesRigGlb(), { title: 'A lean with a nod added on attack', seconds: 8, program: stillLean(), table: 'lean', oneShot: true });
    const [played] = playRun(gpu(), dir(), [statesCall(d, STEP + 1)]);
    const f = played!.get(STEP);
    const deg = f ? spineAboutX(f) : null;
    none(deg !== null && Math.abs(deg - 30) <= 1e-4 ? [] : [`walker#spine at step ${STEP} turns ${deg}° about x, not 30° within 1e-4°`], 'the add one-shot over the lean');
  }, TIMEOUT);
});
