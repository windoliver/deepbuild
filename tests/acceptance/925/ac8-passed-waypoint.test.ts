import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
import type { V3 } from './graphs.ts';
import { AC, INTERFACE, PLANTS, bakeOne, claimRefusal, navlib, plantedLink } from './helpers.ts';
import { dist, followItem, followPiece, ticks, type Tick } from './follows.ts';

prebuild(() => { logicBin(); });

const CORNER: V3[] = [[0, 0, 0], [5, 0, 0], [5, 0, 5]];
const PUSHED = 45;
const PUSH: V3 = [2, 0, 2];

function pushed(run: Tick[]): Tick {
  const before = run.find((x) => x.step === PUSHED - 1)!;
  expect(dist(before.pos, [3, 0, 0]), `the unit is at (3, 0) before step ${PUSHED}: ${show(before as never)}`).toBeLessThanOrEqual(1e-9);
  return run.find((x) => x.step === PUSHED)!;
}

describe(`${AC[8]} follow moves on once the route left to walk lies past the current waypoint, and a follow that waits for arrival fails`, () => {
  it(`${AC[8]} on a route from (0, 0) to (5, 0) to (5, 5) with arrival 1 m, a unit moved from (3, 0) to (5, 2) has a velocity along +y above 0 on the next step`, () => {
    const f = followItem('corner', INTERFACE, CORNER, [{ step: PUSHED, by: PUSH }]);
    const n = navlib();
    const t = pushed(ticks(bakeOne(followPiece(f, [n.ref], [], n.assets), PUSHED + 2, 'follow, pushed past the corner')));
    expect(t.vel[2], `the velocity along +y (the route's z) at step ${PUSHED}: ${show(t as never)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[8]} a planted follow that waits to come within arrival of the corner turns back toward (5, 0) and fails, naming the step`, () => {
    const f = followItem('corner', `lib:${PLANTS.passed}`, CORNER, [{ step: PUSHED, by: PUSH }]);
    const n = navlib();
    const planted = plantedLink(n, 'passed');
    const t = pushed(ticks(bakeOne(followPiece(f, [planted.link], [planted.pack], planted.assets), PUSHED + 2, 'the planted follow, pushed past the corner')));
    expect(t.vel[2], `the planted follow turns back toward (5, 0) at step ${PUSHED}: ${show(t as never)}`).toBeLessThan(0);
    const named = claimRefusal(n, 'passed');
    expect(Number.isInteger(named['step']), `the refusal names the step: ${show(named)}`).toBe(true);
  }, TIMEOUT);
});
