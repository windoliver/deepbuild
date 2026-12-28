import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
import type { V3 } from '../925/graphs.ts';
import { INTERFACE, PLANTS, bakeOne, claimRefusal, navlib, plantedLink, type Plant } from '../925/helpers.ts';
import { GOAL, STEPS, STRAIGHT, dist, followItem, followPiece, probeAt, probes, ticks, type FollowItem, type Tick } from '../925/follows.ts';
import { AC } from './walks.ts';

prebuild(() => { logicBin(); });

const CORNER: V3[] = [[0, 0, 0], [5, 0, 0], [5, 0, 5]];
const PUSHED = 45;

function run(f: (module: string) => FollowItem, steps: number, plant?: Plant) {
  const n = navlib();
  if (!plant) return bakeOne(followPiece(f(INTERFACE), [n.ref], [], n.assets), steps, 'nav.astar\'s follow');
  const p = plantedLink(n, plant);
  return bakeOne(followPiece(f(`lib:${PLANTS[plant]}`), [p.link], [p.pack], p.assets), steps, `the planted ${PLANTS[plant]}`);
}
const refusedAtStep = (plant: Plant): void => {
  const named = claimRefusal(navlib(), plant);
  expect(Number.isInteger(named['step']), `claiming nav.lib@1, ${PLANTS[plant]} is refused naming the step: ${show(named)}`).toBe(true);
};
function pushedRun(plant?: Plant): Tick {
  const r = ticks(run((m) => followItem('corner', m, CORNER, [{ step: PUSHED, by: [2, 0, 2] }]), PUSHED + 2, plant));
  const before = r.find((x) => x.step === PUSHED - 1)!;
  expect(dist(before.pos, [3, 0, 0]), `the unit is at (3, 0) before step ${PUSHED}: ${show(before as never)}`).toBeLessThanOrEqual(1e-9);
  return r.find((x) => x.step === PUSHED)!;
}

describe(`${AC[2]} #925's follow criteria still hold: 2 m/s at 0.5 m from the goal, off_route at 0.79 / 0.81 m, and moving on past a waypoint the unit was pushed beyond`, () => {
  it(`${AC[2]} at 4 m/s with arrival 1 m, follow moves a unit at 2 m/s within 1e-6 at 0.5 m from the goal, stops within 0.05 m of it and never passes it; a follow that doesn't slow passes it and is refused, naming the step`, () => {
    const b = run((m) => followItem('arrive', m, STRAIGHT, [], [probeAt([9.5, 0, 0])]), STEPS);
    const [half] = probes(b, 1);
    expect(half!.vel[0], `at 0.5 m from the goal the unit moves toward it: ${show(half!.vel)}`).toBeGreaterThan(0);
    expect(Math.abs(Math.hypot(...half!.vel) - 2), `at 0.5 m from the goal the speed is 2 m/s within 1e-6: ${show(half!.vel)}`).toBeLessThanOrEqual(1e-6);
    const r = ticks(b);
    expect(r.find((t) => t.pos[0] > GOAL[0]), 'the unit never passes the goal').toBeUndefined();
    const last = r[r.length - 1]!;
    expect([dist(last.pos, GOAL) <= 0.05, Math.hypot(...last.vel) <= 1e-3], `the unit stops within 0.05 m of the goal: ${show(last as never)}`).toEqual([true, true]);
    const planted = ticks(run((m) => followItem('arrive', m, STRAIGHT), STEPS, 'slow'));
    expect(planted.find((t) => t.pos[0] > GOAL[0])?.step, 'the planted follow passes the goal').toEqual(expect.any(Number));
    refusedAtStep('slow');
  }, TIMEOUT);

  it(`${AC[2]} on the straight 10 m route with radius 0.4 m, off_route reads false at 0.79 m sideways and true at 0.81 m; a follow that measures to the next waypoint reads true at 0.5 m and is refused, naming the step`, () => {
    const at = (plant?: Plant) => probes(run((m) => followItem('stray', m, STRAIGHT, [], [probeAt([5, 0, 0.79]), probeAt([5, 0, 0.81]), probeAt([5, 0, 0.5])]), 1, plant), 3).map((p) => p.off);
    expect(at(), 'off_route at 0.79 m, 0.81 m and 0.5 m sideways').toEqual([0, 1, 0]);
    expect(at('stray')[2], 'the planted follow reads true at 0.5 m sideways').toBe(1);
    refusedAtStep('stray');
  }, TIMEOUT);

  it(`${AC[2]} on (0, 0) → (5, 0) → (5, 5) with arrival 1 m, a unit pushed from (3, 0) to (5, 2) heads along +z on the next step; a follow that waits for arrival turns back and is refused, naming the step`, () => {
    expect(pushedRun().vel[2], 'the velocity along +z after the push').toBeGreaterThan(0);
    expect(pushedRun('passed').vel[2], 'the planted follow turns back toward (5, 0)').toBeLessThan(0);
    refusedAtStep('passed');
  }, TIMEOUT);
});
