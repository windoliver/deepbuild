import { describe, expect, it } from 'vitest';
import { nodeAt, type Nav } from './graph.ts';
import { AC, TIMEOUT, bakeLogic, bakeNav, crossingsOf, passedWrong, physics, prebuild, reach, show, stagedPiece, type JsonObject } from './helpers.ts';
import { BLOCK_15_EDGE_TOP, BLOCK_1_EDGE_TOP, BLOCK_1_INNER_TOP, FOOT_OF_15, ON_FLOOR, linkParams, threeBlocks, type V3 } from './level.ts';

prebuild();

const PATHS: Record<string, V3[]> = {
  down: [BLOCK_15_EDGE_TOP, FOOT_OF_15],
  up: [FOOT_OF_15, BLOCK_15_EDGE_TOP],
  gap: [BLOCK_1_INNER_TOP, BLOCK_1_EDGE_TOP, BLOCK_15_EDGE_TOP],
};

function walker(g: Nav): JsonObject {
  return stagedPiece({
    id: 'walker',
    writes: Object.fromEntries(Object.entries(PATHS).map(([n, p]) => [n, { type: 'vec3' as const, count: p.length }])),
    init: PATHS,
    stages: [],
    assets: [g.bytes],
  });
}

describe(`${AC[7]} a stored path's segment that isn't a walk must follow a link of its kind in its direction`, () => {
  it(`${AC[7]} a path down the drop link across the 1.5 m block's edge passes; the same two nodes upward fail, as does a segment across the 3 m gap between the blocks' tops, each naming the segment, though every point is on the graph`, async () => {
    const w = threeBlocks();
    const g = await bakeNav(linkParams(), w, 2);
    const [top, foot] = [nodeAt(g, BLOCK_15_EDGE_TOP), nodeAt(g, FOOT_OF_15)];
    expect(g.links.some((l) => l.kind === 'drop' && l.a === top && l.b === foot), 'a drop link joins the 1.5 m block\'s edge to the floor at its foot').toBe(true);
    expect(g.links.some((l) => l.a === foot && l.b === top), 'no link climbs back between them').toBe(false);
    expect(Object.values(PATHS).flat().filter((p) => nodeAt(g, p) === undefined), 'every point of each path is on the graph').toEqual([]);
    const { bake } = bakeLogic(walker(g), 2);
    const [down, up, gap] = physics(['down', 'up', 'gap'].map((n) => reach({ world: w, graph: g, starts: [ON_FLOOR], goals: [FOOT_OF_15], paths: [`walker.${n}`], bake })));
    expect(passedWrong(down!, 'the path down the drop link'), 'nav.reach passes it').toEqual([]);
    const segments = (r: JsonObject) => crossingsOf(r).map((c) => [c['array'], c['segment']]);
    expect(up!['verdict'], `the path up between the same nodes fails: ${show(up)}`).toBe('FAIL');
    expect(segments(up!), 'its one crossing names segment 0').toEqual([['walker.up', 0]]);
    expect(gap!['verdict'], `the path across the gap fails: ${show(gap)}`).toBe('FAIL');
    expect(segments(gap!), 'its one crossing names segment 1').toEqual([['walker.gap', 1]]);
  }, TIMEOUT);
});
