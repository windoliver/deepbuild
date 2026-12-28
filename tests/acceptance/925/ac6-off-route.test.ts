import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
import { AC, INTERFACE, PLANTS, bakeOne, claimRefusal, navlib, plantedLink } from './helpers.ts';
import { GOAL, STEPS, STRAIGHT, dist, followItem, followPiece, ticks } from './follows.ts';

prebuild(() => { logicBin(); });

const MOVED = 60;

describe(`${AC[6]} off_route reads true for a unit pushed past 2 × its radius from the route, false within it, and a follow that never reports fails`, () => {
  it(`${AC[6]} a unit of radius 0.4 m on a straight 10 m route at 4 m/s in a 60 Hz world, moved 1.0 m sideways at step 60, reads off_route true on that step`, () => {
    const f = followItem('push_1_0', INTERFACE, STRAIGHT, [{ step: MOVED, by: [0, 0, 1.0] }]);
    const n = navlib();
    const run = ticks(bakeOne(followPiece(f, [n.ref], [], n.assets), STEPS, 'follow, pushed 1.0 m'));
    const t = run.find((x) => x.step === MOVED)!;
    expect(t.off, `off_route reads true at step ${MOVED}: ${show(t as never)}`).toBe(1);
  }, TIMEOUT);

  it(`${AC[6]} moved 0.5 m sideways instead, off_route reads false on every step and the unit still stops within 0.05 m of the goal`, () => {
    const f = followItem('push_0_5', INTERFACE, STRAIGHT, [{ step: MOVED, by: [0, 0, 0.5] }]);
    const n = navlib();
    const run = ticks(bakeOne(followPiece(f, [n.ref], [], n.assets), STEPS, 'follow, pushed 0.5 m'));
    expect(run.filter((x) => x.off !== 0).map((x) => x.step), 'off_route reads false on every step').toEqual([]);
    expect(dist(run[run.length - 1]!.pos, GOAL), 'the unit stops within 0.05 m of the goal').toBeLessThanOrEqual(0.05);
  }, TIMEOUT);

  it(`${AC[6]} a planted follow that never reports reads false at 1.0 m and fails, naming the step`, () => {
    const f = followItem('push_1_0', `lib:${PLANTS.report}`, STRAIGHT, [{ step: MOVED, by: [0, 0, 1.0] }]);
    const n = navlib();
    const planted = plantedLink(n, 'report');
    const run = ticks(bakeOne(followPiece(f, [planted.link], [planted.pack], planted.assets), STEPS, 'the planted follow, pushed 1.0 m'));
    expect(run.find((x) => x.step === MOVED)!.off, `the planted follow reads false at step ${MOVED}, 1.0 m off the route`).toBe(0);
    const named = claimRefusal(n, 'report');
    expect(Number.isInteger(named['step']), `the refusal names the step: ${show(named)}`).toBe(true);
  }, TIMEOUT);
});
