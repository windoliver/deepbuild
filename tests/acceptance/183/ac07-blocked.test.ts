import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bake, bakeLogic, failuresOf, logicPiece, physics, prebuild, reachCall, samePoint, show } from './helpers.ts';
import { GOALS, OFF_GRAPH, START, gridParams, level } from './level.ts';
import { searchedPath } from './paths.ts';

prebuild();

describe(`${AC[7]} a missing graph or bake is BLOCKED, never PASS, and a start off the graph fails naming it`, () => {
  it(`${AC[7]} with the graph deleted, or with stored paths and the bake deleted, nav.reach is BLOCKED; with a start off the graph it fails, naming the start`, async () => {
    const w = level();
    const g = await bake(gridParams(), w);
    const path = searchedPath(g, START, GOALS[0]!.at);
    const { bake: baked } = bakeLogic(logicPiece({ id: 'guide', writes: { to_goal: { type: 'vec3', count: path.length } }, init: { to_goal: path }, assets: [g.bytes] }), 2);
    const goals = GOALS.map((x) => x.at);
    const [noGraph, noBake, withBake, off] = physics([
      reachCall({ world: w, graph: null, starts: [START], goals, paths: ['guide.to_goal'], bake: baked }),
      reachCall({ world: w, graph: g, starts: [START], goals, paths: ['guide.to_goal'], bake: null }),
      reachCall({ world: w, graph: g, starts: [START], goals, paths: ['guide.to_goal'], bake: baked }),
      reachCall({ world: w, graph: g, starts: [OFF_GRAPH], goals }),
    ]);
    expect(noGraph!['verdict'], `with the graph deleted nav.reach is BLOCKED: ${show(noGraph)}`).toBe('BLOCKED');
    expect(noBake!['verdict'], `with the bake deleted nav.reach is BLOCKED: ${show(noBake)}`).toBe('BLOCKED');
    expect(withBake!['verdict'], `the same call with the bake passes, so the bake is what was missing: ${show(withBake)}`).toBe('PASS');
    expect(off!['verdict'], `a start inside the west wall fails: ${show(off)}`).toBe('FAIL');
    expect(failuresOf(off!).some((f) => samePoint(f['start'], OFF_GRAPH) && /start/.test(String(f['what'] ?? ''))), `a failure names the start off the graph, ${show(OFF_GRAPH)}: ${show(off!['failures'])}`).toBe(true);
  }, TIMEOUT);
});
