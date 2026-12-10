import { describe, expect, it } from 'vitest';
import { linkName } from './graph.ts';
import { AC, TIMEOUT, bakeNav } from './helpers.ts';
import { blockFaults, oneWayFaults } from './judges.ts';
import { linkParams, threeBlocks } from './level.ts';

describe(`${AC[1]} the three-block level: jumps and drops across the 1.0 m block, drops only across the 1.5 m block, nothing across the 4.0 m block, each link one way`, () => {
  it(`${AC[1]} baked at 0.25 m for a capsule of radius 0.38 m and height 1.45 m, climb 0.35 m, jump.rise 1.25 m and drop.fall 3.4 m, the graph has jump links up and drop links down across each edge of the 1.0 m block, only drop links down across the 1.5 m block's, none across the 4.0 m block's, and no jump or drop link both ways`, async () => {
    const g = await bakeNav(linkParams(), threeBlocks(), 2);
    expect([g.cell, g.radius, g.climb].map((v) => Number(v.toFixed(4))), 'the graph\'s header holds the bake\'s cell, radius and climb').toEqual([0.25, 0.38, 0.35]);
    expect(blockFaults(g), 'the three blocks hold the jump, drop and one-way rules').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a planted baker that adds each drop link both ways (drop_both_ways) fails, naming the first such link`, async () => {
    const g = await bakeNav(linkParams(), threeBlocks(), 2, 'drop_both_ways');
    const keyed = new Set(g.links.map((l) => `${l.kind} ${l.a} ${l.b}`));
    const first = g.links.find((l) => l.kind === 'drop' && keyed.has(`drop ${l.b} ${l.a}`));
    expect(first, 'the planted baker\'s graph holds a drop link made both ways').toBeDefined();
    expect(oneWayFaults(g)[0], 'the judge\'s first fault names the first drop link made both ways').toBe(`${linkName(g, first!)} is made both ways`);
  }, TIMEOUT);
});
