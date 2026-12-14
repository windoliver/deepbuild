import { describe, it } from 'vitest';
import { none, requireMetal, useDir, useGpu, view3dCall, writeJson } from '../448/helpers.ts';
import { AC, BOTH, CAM, EXCHANGED, type Suns, budgetNotices, droppedFailures, frameOf, lxText, ownsFailures, postDoc, receiverOf, runGpu } from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();
const SWAPPED: Suns = { first: 'sun_a', lux: EXCHANGED, casting: BOTH };
const ONLY_B: Suns = { first: 'sun_a', lux: EXCHANGED, casting: ['sun_b'] };

describe(`${ID} the exchanged illuminances move the shadow and the report together`, () => {
  it(`${ID} sun_a at 400 lx and sun_b at 100 lx, sun_a first: sun_a's shadow is the one drawn, the notice names sun_b alone, and frames 1 and 2 of the unchanged view carry no lights_over_budget notice`, () => {
    requireMetal();
    const out = dir();
    const what = lxText(SWAPPED);
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'exchanged', postDoc('exchanged', SWAPPED)), size: CAM.size, frames: 3, capture: [0], targets: ['linear'] })]);
    const f0 = frameOf(reply!, 0, what);
    const failures = [...droppedFailures(f0, 'sun_b', what), ...ownsFailures(receiverOf(out, f0, what), SWAPPED, 'sun_a', what)];
    for (const n of [1, 2]) {
      const again = budgetNotices(frameOf(reply!, n, what), what);
      if (again.length > 0) failures.push(`${what}: frame ${n}, the unchanged view drawn again, repeats the budget notice ${JSON.stringify(again)}`);
    }
    none(failures, what);
  }, 3_600_000);

  it(`${ID} with only sun_b asking for a shadow and sun_a first, at sun_a 400 lx and sun_b 100 lx: sun_b's shadow is drawn and no lights_over_budget notice names either sun`, () => {
    requireMetal();
    const out = dir();
    const what = lxText(ONLY_B);
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'only-b', postDoc('only-b', ONLY_B)), size: CAM.size, targets: ['linear'] })]);
    const f0 = frameOf(reply!, 0, what);
    const failures = ownsFailures(receiverOf(out, f0, what), ONLY_B, 'sun_b', what);
    for (const n of budgetNotices(f0, what)) {
      const named = [...n.lights, ...n.shadows].filter((id) => id === 'sun_a' || id === 'sun_b');
      if (named.length > 0) failures.push(`${what}: the lights_over_budget notice ${JSON.stringify(n)} reports ${named.join(' and ')} as dropped`);
    }
    none(failures, what);
  }, 3_600_000);
});
