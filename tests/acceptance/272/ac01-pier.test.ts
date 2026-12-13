import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeNav } from './helpers.ts';
import { DROP_TAG, pierLevel, pierParams } from './level.ts';
import { nearEastByScan, pierMisses, pierNodes, type Miss } from './tags.ts';

const within = (d: number, want: number): boolean => Math.abs(d - want) <= 0.13;

describe(`${AC[1]} near_drop on the pier tags exactly the nodes within 1.2 m of its east edge, where the floor below lies past drop.fall`, () => {
  it(`${AC[1]} the pier baked at 0.25 m with drop.fall 3.4 m and near_drop 1.2 tags exactly the pier nodes a brute-force scan finds within 1.2 m of its east edge`, async () => {
    const g = await bakeNav(pierParams(), pierLevel(), 2);
    expect(g.tagNames, 'the header lists the one tag').toEqual([DROP_TAG]);
    const pier = pierNodes(g);
    expect([pier.some((i) => nearEastByScan(g, i)), pier.some((i) => !nearEastByScan(g, i))], `the pier holds nodes near its east edge and nodes away from it: ${pier.length} nodes`).toEqual([true, true]);
    expect(pierMisses(g, DROP_TAG).map((m) => m.text), 'every pier node is tagged as the scan finds it').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a planted tagger ignoring the distance (near_drop_any_distance) tags a node 2 m from the east edge, and one ignoring the floor below (near_drop_ignores_floor_below) tags a node 0.6 m from the west edge, each failing and naming the node`, async () => {
    const far = pierMisses(await bakeNav(pierParams(), pierLevel(), 2, 'near_drop_any_distance'), DROP_TAG);
    const west = pierMisses(await bakeNav(pierParams(), pierLevel(), 2, 'near_drop_ignores_floor_below'), DROP_TAG);
    const named = (ms: Miss[], at: (m: Miss) => number, d: number): string[] => ms.filter((m) => m.tagged && within(at(m), d)).map((m) => m.text);
    expect(named(far, (m) => m.east, 2).length, `near_drop_any_distance fails naming a node 2 m from the east edge: ${JSON.stringify(far.slice(0, 5).map((m) => m.text))}`).toBeGreaterThan(0);
    expect(named(west, (m) => m.west, 0.6).length, `near_drop_ignores_floor_below fails naming a node 0.6 m from the west edge: ${JSON.stringify(west.slice(0, 5).map((m) => m.text))}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
