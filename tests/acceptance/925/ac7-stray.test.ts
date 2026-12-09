import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
import { AC, INTERFACE, PLANTS, bakeOne, claimRefusal, navlib, plantedLink } from './helpers.ts';
import { STRAIGHT, followItem, followPiece, probeAt, probes } from './follows.ts';

prebuild(() => { logicBin(); });

describe(`${AC[7]} off_route turns at 2 × the radius from the route, and a follow that measures to the next waypoint fails`, () => {
  it(`${AC[7]} on the straight 10 m route, off_route reads false at 0.79 m sideways and true at 0.81 m`, () => {
    const f = followItem('stray', INTERFACE, STRAIGHT, [], [probeAt([5, 0, 0.79]), probeAt([5, 0, 0.81])]);
    const n = navlib();
    const [inside, outside] = probes(bakeOne(followPiece(f, [n.ref], [], n.assets), 1, 'follow at 0.79 m and 0.81 m'), 2);
    expect([inside!.off, outside!.off], 'off_route at 0.79 m and at 0.81 m sideways').toEqual([0, 1]);
  }, TIMEOUT);

  it(`${AC[7]} a planted follow that measures to the next waypoint, 5 m ahead, reads true at 0.5 m sideways and fails, naming the step`, () => {
    const f = followItem('stray', `lib:${PLANTS.stray}`, STRAIGHT, [], [probeAt([5, 0, 0.5])]);
    const n = navlib();
    const planted = plantedLink(n, 'stray');
    const [half] = probes(bakeOne(followPiece(f, [planted.link], [planted.pack], planted.assets), 1, 'the planted follow at 0.5 m'), 1);
    expect(half!.off, 'the planted follow reads true at 0.5 m sideways, 5 m short of the next waypoint').toBe(1);
    const named = claimRefusal(n, 'stray');
    expect(Number.isInteger(named['step']), `the refusal names the step: ${show(named)}`).toBe(true);
  }, TIMEOUT);
});
