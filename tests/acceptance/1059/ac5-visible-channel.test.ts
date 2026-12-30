import { describe, it } from 'vitest';
import { AC, TIMEOUT, VISIBLE, drawnScene, none, playRun, statesCall, useBin, useDir, visibleOf } from './helpers.ts';
import { firstFixture } from './programs.ts';
import { statesRigGlb } from './rig.ts';

const STEPS = Array.from({ length: 14 }, (_, i) => 298 + i);
const wanted = (k: number): boolean => k >= 300 && k < 306;

describe(`${AC[5]} a bool visible channel that is true only in state 2`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[5]} visible reads true from step 300 and false from step 306, with no fade; a mixer that takes the largest-weight state fails, naming the channel and the step`, () => {
    const d = drawnScene(dir(), statesRigGlb(), { title: 'A visible channel true only in jump', seconds: 8, program: firstFixture(), table: 'first', oneShot: true });
    const [played] = playRun(gpu(), dir(), [statesCall(d, 320)]);
    const failures = STEPS.flatMap((k) => {
      const f = played!.get(k);
      const got = f ? visibleOf(f) : undefined;
      return got === wanted(k) ? [] : [`${VISIBLE} at step ${k} reads ${JSON.stringify(got)}, not ${wanted(k)}`];
    });
    none(failures, 'the visible channel through the two changes');
  }, TIMEOUT);
});
