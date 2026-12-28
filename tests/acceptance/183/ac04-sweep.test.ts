import { describe, expect, it } from 'vitest';
import { offGraphAlong } from './graph.ts';
import { AC, TIMEOUT, bake, bakeLogic, crossingsOf, logicPiece, passedWrong, physics, prebuild, reachCall, show } from './helpers.ts';
import { ACROSS_GAP, GAP, gridParams, level } from './level.ts';

prebuild();

describe(`${AC[4]} a graph baked without the erosion has a route through the 0.5 m gap, and a path along it fails the capsule's sweep`, () => {
  it(`${AC[4]} the planted baker skip_erosion joins the two sides of the gap, and a stored path through it, every point on that graph, fails nav.reach on the sweep, naming the segment and the wall it hits`, async () => {
    const w = level();
    const g = await bake(gridParams(), w, 'skip_erosion');
    const path = [ACROSS_GAP.south, ACROSS_GAP.north];
    expect(offGraphAlong(g, path[0]!, path[1]!), 'the planted graph holds every point along the path through the gap').toBeNull();
    const [joined] = physics([reachCall({ world: w, graph: g, starts: [ACROSS_GAP.south], goals: [ACROSS_GAP.north] })]);
    expect(passedWrong(joined!, 'the planted graph across the gap'), 'the planted graph has a route through the gap').toEqual([]);
    const { bake: baked } = bakeLogic(logicPiece({ id: 'squeeze', writes: { through_gap: { type: 'vec3', count: 2 } }, init: { through_gap: path }, assets: [g.bytes] }), 2);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [ACROSS_GAP.south], goals: [ACROSS_GAP.north], paths: ['squeeze.through_gap'], bake: baked })]);
    expect(r!['verdict'], `nav.reach fails the path through the gap: ${show(r)}`).toBe('FAIL');
    const crossings = crossingsOf(r!);
    expect(crossings.length, `one crossing: ${show(crossings)}`).toBe(1);
    expect(crossings[0]!['array'], 'the crossing names the array').toBe('squeeze.through_gap');
    expect(crossings[0]!['segment'], 'the crossing names the one segment').toBe(0);
    expect(GAP.walls, `the crossing names a wall of the gap it hits: ${show(crossings[0])}`).toContain(crossings[0]!['hit']);
  }, TIMEOUT);
});
