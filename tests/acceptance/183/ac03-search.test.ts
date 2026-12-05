import { describe, expect, it } from 'vitest';
import { nodeAt, offGraphAlong, type Graph } from './graph.ts';
import { AC, TIMEOUT, bake, bakeLogic, crossingsOf, firstStepHolding, logicPiece, passedWrong, physics, prebuild, reachCall, show } from './helpers.ts';
import { GOALS, START, gridParams, level, type V3 } from './level.ts';
import { cutCorner, searchedPath } from './paths.ts';

prebuild();

const WALL_END: [number, number] = [4.1, 9.0];
const arraysOf = (id: string): string[] => GOALS.map((_, i) => `${id}.to_goal_${i + 1}`);

function guide(id: string, g: Graph, paths: V3[][]) {
  const writes = Object.fromEntries(paths.map((p, i) => [`to_goal_${i + 1}`, { type: 'vec3' as const, count: p.length }]));
  const init = Object.fromEntries(paths.map((p, i) => [`to_goal_${i + 1}`, p]));
  return logicPiece({ id, writes, init, assets: [g.bytes] });
}

describe(`${AC[3]} a logic item that names the graph and writes its own search's paths passes nav.reach, and a search that cuts a corner fails`, () => {
  it(`${AC[3]} the item's grid search from the start to each goal, each path written as an array of points, passes nav.reach`, async () => {
    const w = level();
    const g = await bake(gridParams(), w);
    const paths = GOALS.map((x) => searchedPath(g, START, x.at));
    const { bake: baked } = bakeLogic(guide('guide', g, paths), 2);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [START], goals: GOALS.map((x) => x.at), paths: arraysOf('guide'), bake: baked })]);
    expect(passedWrong(r!, 'the item\'s own paths'), 'nav.reach passes the level and the item\'s stored paths').toEqual([]);
    expect(crossingsOf(r!), 'no stored path crosses blocked space').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} a planted search that cuts a corner at the west wall's end fails, naming the array, the step, the segment and the first point off the graph`, async () => {
    const w = level();
    const g = await bake(gridParams(), w);
    const clean = GOALS.map((x) => searchedPath(g, START, x.at));
    const cut = cutCorner(g, clean[0]!, WALL_END);
    const { bake: baked, reply } = bakeLogic(guide('cutter', g, [cut.points, clean[1]!, clean[2]!]), 2);
    const array = arraysOf('cutter')[0]!;
    const step = firstStepHolding(reply, array);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [START], goals: GOALS.map((x) => x.at), paths: arraysOf('cutter'), bake: baked })]);
    expect(r!['verdict'], `nav.reach fails the cut path: ${show(r)}`).toBe('FAIL');
    const crossings = crossingsOf(r!);
    expect(crossings.length, `one crossing, on the cut path: ${show(crossings)}`).toBe(1);
    const c = crossings[0]!;
    expect([c['array'], c['step'], c['segment']], `the crossing names the array, the step it was written at and the segment that cuts the corner: ${show(c)}`).toEqual([array, step, cut.segment]);
    const p = c['point'] as number[];
    const [a, b] = [cut.points[cut.segment]!, cut.points[cut.segment + 1]!];
    const along = ((p[0]! - a[0]) * (b[0] - a[0]) + (p[2]! - a[2]) * (b[2] - a[2])) / ((b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2);
    const across = Math.abs((p[0]! - a[0]) * (b[2] - a[2]) - (p[2]! - a[2]) * (b[0] - a[0])) / Math.hypot(b[0] - a[0], b[2] - a[2]);
    expect(Array.isArray(p) && along >= 0 && along <= 1 && across < g.cell, `the point named lies on the segment ${show([a, b])}: ${show(p)}`).toBe(true);
    expect(nodeAt(g, [p[0]!, p[1]!, p[2]!]), `the point named, ${show(p)}, lies on no node of the graph`).toBeUndefined();
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const back = Math.max(0, along - g.cell / length);
    const before: V3 = [a[0] + (b[0] - a[0]) * back, a[1] + (b[1] - a[1]) * back, a[2] + (b[2] - a[2]) * back];
    expect(offGraphAlong(g, a, before), `the point named is the first off the graph: the segment is on the graph up to a cell before it`).toBeNull();
  }, TIMEOUT);
});
