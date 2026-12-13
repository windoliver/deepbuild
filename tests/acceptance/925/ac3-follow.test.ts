import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
import { AC, INTERFACE, PLANTS, bakeOne, claimRefusal, navlib, plantedLink } from './helpers.ts';
import { GOAL, STEPS, STRAIGHT, dist, followItem, followPiece, probeAt, probes, ticks } from './follows.ts';

prebuild(() => { logicBin(); });

describe(`${AC[3]} follow slows inside arrival, stops at the goal and never passes it, and a follow that doesn't slow fails`, () => {
  it(`${AC[3]} follow at 4 m/s with arrival 1 m moves a unit at 2 m/s within 1e-6 at 0.5 m from the goal, stops within 0.05 m of it and never passes it`, () => {
    const f = followItem('arrive', INTERFACE, STRAIGHT, [], [probeAt([9.5, 0, 0])]);
    const n = navlib();
    const b = bakeOne(followPiece(f, [n.ref], [], n.assets), STEPS, 'follow along 10 m');
    const [half] = probes(b, 1);
    expect(half!.vel[0], `at 0.5 m from the goal the unit moves toward it: ${show(half!.vel)}`).toBeGreaterThan(0);
    expect(Math.abs(Math.hypot(...half!.vel) - 2), `at 0.5 m from the goal the unit moves at 2 m/s within 1e-6: ${show(half!.vel)}`).toBeLessThanOrEqual(1e-6);
    const run = ticks(b);
    const past = run.find((t) => t.pos[0] > GOAL[0]);
    expect(past, `the unit never passes the goal: ${show(past as never)}`).toBeUndefined();
    const last = run[run.length - 1]!;
    expect(dist(last.pos, GOAL), `the unit stops within 0.05 m of the goal: ${show(last as never)}`).toBeLessThanOrEqual(0.05);
    expect(Math.hypot(...last.vel), 'and stays there').toBeLessThanOrEqual(1e-3);
  }, TIMEOUT);

  it(`${AC[3]} a planted follow that doesn't slow passes the goal and fails, naming the step`, () => {
    const f = followItem('arrive', `lib:${PLANTS.slow}`, STRAIGHT);
    const n = navlib();
    const planted = plantedLink(n, 'slow');
    const run = ticks(bakeOne(followPiece(f, [planted.link], [planted.pack], planted.assets), STEPS, 'the planted follow'));
    const past = run.find((t) => t.pos[0] > GOAL[0]);
    expect(past?.step, `the planted follow passes the goal at some step: ${show(past as never)}`).toEqual(expect.any(Number));
    const named = claimRefusal(n, 'slow');
    expect(Number.isInteger(named['step']), `the refusal names the step: ${show(named)}`).toBe(true);
  }, TIMEOUT);
});
