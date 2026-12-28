import { describe, expect, it } from 'vitest';
import { centre, nearestReached, nodeAt, searchFrom } from './graph.ts';
import { AC, TIMEOUT, bake, failuresOf, passedWrong, physics, prebuild, reachCall, samePoint, show } from './helpers.ts';
import { GOALS, START, THIRD, gridParams, level, walled } from './level.ts';

prebuild();

describe(`${AC[1]} the 12 × 12 m level passes nav.reach with a route to each goal, and with one corridor walled off fails naming the start, the goal and the nearest node reached`, () => {
  it(`${AC[1]} the level baked as a grid at 0.1 m for a capsule of radius 0.3 m and height 1.8 m, climb 0.35 m and slope 45° passes nav.reach from the start to each of its three goals`, async () => {
    const w = level();
    const g = await bake(gridParams(), w);
    expect([g.form, g.radius, g.height, g.climb, g.slope, g.cell].map((v) => (typeof v === 'number' ? Number(v.toFixed(4)) : v)), 'the graph\'s header holds the bake\'s form and params').toEqual(['grid', 0.3, 1.8, 0.35, 45, 0.1]);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [START], goals: GOALS.map((x) => x.at) })]);
    expect(passedWrong(r!, 'the level'), 'nav.reach passes the level').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} the same level with the corridor through the gate walled off fails, naming the start, the third goal behind the wall and the node nearest it that the search reached`, async () => {
    const w = walled();
    const g = await bake(gridParams(), w);
    const from = nodeAt(g, START);
    expect(from, 'the start lies on a node of the walled level\'s graph').toBeDefined();
    const nearest = nearestReached(g, searchFrom(g, from!), THIRD);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [START], goals: GOALS.map((x) => x.at) })]);
    expect(r!['verdict'], `nav.reach fails the walled level: ${show(r)}`).toBe('FAIL');
    const named = failuresOf(r!);
    expect(named.length, `one failure, for the third goal alone: ${show(named)}`).toBe(1);
    const f = named[0]!;
    expect(samePoint(f['start'], START), `the failure names the start ${show(START)}: ${show(f)}`).toBe(true);
    expect(samePoint(f['goal'], THIRD), `the failure names the goal behind the wall ${show(THIRD)}: ${show(f)}`).toBe(true);
    expect(nearest, `the failure names the node nearest that goal that a search from the start reaches, one of ${show(nearest.map((i) => [i, centre(g, i)]))}: ${show(f)}`).toContain(Number(f['nearest']));
  }, TIMEOUT);
});
