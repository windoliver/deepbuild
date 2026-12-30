import { describe, it } from 'vitest';
import { AC, FIRST_CHANGES, TIMEOUT, drawnScene, none, playRun, referenceWeights, stateName, statesCall, useBin, useDir, weightsOf, type Weights } from './helpers.ts';
import { firstFixture } from './programs.ts';
import { statesRigGlb } from './rig.ts';

const STEPS = Array.from({ length: 36 }, (_, i) => 296 + i);
const AT_309: Weights = { 1: 0.375, 2: 0.375, 0: 0.25 };

describe(`${AC[2]} a change from 1 to 2 at step 300 and from 2 to 0 at step 306, inside the first fade`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[2]} the weights sum to 1 within 1e-9 at every step, none moves more than 1/12 + 1e-6 in a step, and step 309 reads 0.375, 0.375 and 0.25; dropping the old fade at step 306 fails, naming the step and the state`, () => {
    const d = drawnScene(dir(), statesRigGlb(), { title: 'Two state changes inside one fade', seconds: 8, program: firstFixture(), table: 'first', oneShot: false });
    const [played] = playRun(gpu(), dir(), [statesCall(d, 340)]);
    const failures: string[] = [];
    let before: Weights | null = null;
    for (const k of STEPS) {
      const f = played!.get(k);
      const w = f ? weightsOf(f) : `no frame`;
      if (typeof w === 'string') { failures.push(`step ${k}: ${w}`); before = null; continue; }
      const sum = w[0]! + w[1]! + w[2]!;
      if (!(Math.abs(sum - 1) <= 1e-9)) failures.push(`step ${k}: the weights sum to ${sum}, not 1 within 1e-9`);
      if (before) for (const v of [0, 1, 2]) if (!(Math.abs(w[v]! - before[v]!) <= 1 / 12 + 1e-6)) failures.push(`step ${k}: ${stateName(v)} moves from ${before[v]} to ${w[v]} in one step`);
      const want = referenceWeights(k, 1, FIRST_CHANGES);
      for (const v of [0, 1, 2]) if (!(Math.abs(w[v]! - (want[v] ?? 0)) <= 1e-6)) failures.push(`step ${k}: ${stateName(v)} weighs ${w[v]}, not ${want[v] ?? 0} within 1e-6`);
      if (k === 309) for (const v of [0, 1, 2]) if (!(Math.abs(w[v]! - AT_309[v]!) <= 1e-6)) failures.push(`step 309: ${stateName(v)} reads ${w[v]}, not ${AT_309[v]}`);
      before = w;
    }
    none(failures, 'the weights through the two changes');
  }, TIMEOUT);
});
