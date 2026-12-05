import { describe, expect, it } from 'vitest';
import {
  AC, CARRIAGE, MM_TOLERANCE, PASSING, SLIDE, TIMEOUT, TWO_SECONDS, applied, auditOf, bakeOf, coordinateFailures, failureFailures,
  fourPassingHinges, limitFailures, patchOf, poseOf, prebuild, show, verticalSlider,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[3];

describe(`${ID} a slider written 10 mm under its travel fails at step 0; hinges at, inside, without or a hair past their limits pass`, () => {
  it(`${ID} the 5 kg body on a vertical slider with limits 0.01 to 0.06 m, written at 0, fails at step 0 naming 0 m against 0.01 m, with a patch that slides it 10 mm`, () => {
    const w = verticalSlider();
    const a = auditOf(w, TWO_SECONDS);
    const f = limitFailures(a)[0];
    const failures = failureFailures(f, { joint: SLIDE, measured: 0, limit: 0.01, tolerance: MM_TOLERANCE, unit: 'm' }, 'the slider');
    const ops = patchOf(f);
    if (typeof ops === 'string') failures.push(`the slider: ${ops}`);
    else {
      const patched = applied(w, ops);
      const [before, after] = [poseOf(w, CARRIAGE).pos, poseOf(patched, CARRIAGE).pos];
      const moved = [after[0] - before[0], after[1] - before[1], after[2] - before[2]];
      if (!(Math.abs(moved[0]!) <= MM_TOLERANCE && Math.abs(moved[1]! - 0.01) <= MM_TOLERANCE && Math.abs(moved[2]!) <= MM_TOLERANCE)) {
        failures.push(`the slider's patch moves the carriage by ${show(moved)} m, not 10 mm up its axis`);
      }
      failures.push(...coordinateFailures(bakeOf(patched, 1, [SLIDE]), SLIDE, 0.01, MM_TOLERANCE, 'm'));
    }
    expect(failures, `${failures.join('\n')}\nall failures: ${show(a.failures)}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a hinge written at its limit, one inside, one with no limits and one 0.005° past pass the audit with no limit failure`, () => {
    const a = auditOf(fourPassingHinges(), TWO_SECONDS);
    const named = PASSING.map(([id]) => id).filter((id) => limitFailures(a).some((f) => f['id'] === id));
    expect({ verdict: a.verdict, limitFailuresNaming: named }, `the four hinges' audit: ${show(a.failures)}`).toEqual({ verdict: 'PASS', limitFailuresNaming: [] });
  }, TIMEOUT);
});
