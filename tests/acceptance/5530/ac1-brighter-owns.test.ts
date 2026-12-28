import { describe, it } from 'vitest';
import { failsNaming, none, requireMetal, useDir, useGpu, view3dCall, writeJson } from '../448/helpers.ts';
import { AC, BOTH, CAM, FIRST, type Planted, type Suns, droppedFailures, frameOf, lxText, ownsFailures, postDoc, receiverOf, runGpu } from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();
const ORDERS: Suns[] = [
  { first: 'sun_a', lux: FIRST, casting: BOTH },
  { first: 'sun_b', lux: FIRST, casting: BOTH },
];

function competingFailures(planted?: Planted): string[] {
  const out = dir();
  const calls = ORDERS.map((s) => view3dCall({ doc: writeJson(out, `${s.first}-first`, postDoc(`competing-${s.first}-first`, s)), size: CAM.size, targets: ['linear'] }));
  const replies = runGpu(bin(), out, calls, planted);
  return ORDERS.flatMap((s, i) => {
    const what = lxText(s);
    const f = frameOf(replies[i]!, 0, what);
    return [...droppedFailures(f, 'sun_a', what), ...ownsFailures(receiverOf(out, f, what), s, 'sun_b', what)];
  });
}

describe(`${ID} of two competing suns the brighter owns the one shadow and the dimmer alone is reported`, () => {
  it(`${ID} sun_a at 100 lx and sun_b at 400 lx, in both item orders: sun_b's shadow is the one drawn, the lights_over_budget notice names sun_a alone, and both suns light the unoccluded plane within 2%`, () => {
    requireMetal();
    none(competingFailures(), 'the two competing suns');
  }, 3_600_000);

  it(`${ID} the planted notice_swaps_shadow_ids draws the shipped picture, names sun_b in the notice, and fails naming it`, () => {
    requireMetal();
    failsNaming(competingFailures('notice_swaps_shadow_ids'), ['names ["sun_b"] as losing its shadow'], 'the planted notice_swaps_shadow_ids');
  }, 3_600_000);
});
