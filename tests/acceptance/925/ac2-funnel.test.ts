import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show, type Bake, type JsonObject } from '../190/helpers.ts';
import { physics, prebuild as physicsBuilt } from '../2009/helpers.ts';
import { L_CORRIDOR, lCorridor, type V3 } from './graphs.ts';
import { AC, INTERFACE, PLANTS, bakeOne, navlib, plantedLink } from './helpers.ts';
import { roomsLevel, blocksLevel, type Level } from './levels.ts';
import { ID, pairsItem, pairsPiece, waysAt } from './runs.ts';

prebuild(() => { logicBin(); });
physicsBuilt();

const arrays = (n: number): string[] => Array.from({ length: n }, (_, i) => `${ID}.way_${i}`);
function reach(lv: Level, b: Bake): JsonObject {
  const [r] = physics([{
    call: 'reach', world: lv.world, graph: lv.graph.bytes.toString('base64'),
    starts: [[...lv.pairs[0]!.from]], goals: [[...lv.pairs[0]!.to]], paths: arrays(lv.pairs.length),
    bake: { steps: b.raw['steps']!, ranges: b.raw['ranges'] ?? [] },
  }]);
  return r!;
}
const crossingsOf = (r: JsonObject): JsonObject[] => ((r['result'] as JsonObject | undefined)?.['crossings'] as JsonObject[] | undefined) ?? [];

describe(`${AC[2]} funnelled routes pass nav.reach's sweep, the funnel keeps the capsule's radius off a corner, and a funnel that skips the corner test fails`, () => {
  it(`${AC[2]} every funnelled route from the 50 pairs on both levels, written into arrays a logic item holds, passes nav.reach's paths sweep with no crossing`, async () => {
    for (const lv of [await roomsLevel(), await blocksLevel()]) {
      const p = pairsItem({ graph: lv.graph, pairs: lv.pairs, module: INTERFACE, kinds: lv.kinds, funnel: true });
      const n = navlib();
      const b = bakeOne(pairsPiece(p, [n.ref], [], n.assets), p.steps, `path and funnel over ${lv.name}`);
      const ways = waysAt(b, p.n);
      expect(ways.map((w, i) => (w.length >= 2 ? '' : `pair ${i}: ${w.length} waypoints`)).filter(Boolean), `${lv.name}: every pair is funnelled to waypoints`).toEqual([]);
      const r = reach(lv, b);
      expect([r['ok'], r['verdict'], crossingsOf(r)], `${lv.name}: nav.reach passes every funnelled route with no crossing: ${show(r)}`).toEqual([true, 'PASS', []]);
    }
  }, TIMEOUT);

  it(`${AC[2]} on an L-shaped corridor 2 m wide with a capsule of radius 0.4 m, the funnel gives one waypoint between start and goal, 0.4 m off the inner corner`, () => {
    const g = lCorridor();
    const pair = { from: L_CORRIDOR.start, to: L_CORRIDOR.goal, a: 0, b: 0 };
    const p = pairsItem({ graph: g, pairs: [pair], module: INTERFACE, kinds: 1, funnel: true, budget: 0 });
    const n = navlib();
    const [ways] = waysAt(bakeOne(pairsPiece(p, [n.ref], [], n.assets), 2, 'path and funnel along the L'), 1);
    expect(ways!.length, `start, one waypoint, goal: ${show(ways as never)}`).toBe(3);
    const near = (a: V3, b: V3): boolean => a.every((x, i) => Math.abs(x - b[i]!) <= 1e-9);
    expect([near(ways![0]!, L_CORRIDOR.start), near(ways![2]!, L_CORRIDOR.goal)], 'the waypoints open at the start and end at the goal').toEqual([true, true]);
    const [x, , z] = ways![1]!;
    const [cx, cz] = L_CORRIDOR.corner;
    expect(Math.abs(Math.hypot(x - cx, z - cz) - 0.4), `the waypoint ${show(ways![1] as never)} lies 0.4 m from the inner corner (${cx}, ${cz})`).toBeLessThanOrEqual(1e-6);
    expect(x >= cx - 1e-9 && z <= cz + 1e-9, 'it lies on the corridor\'s side of the corner').toBe(true);
  }, TIMEOUT);

  it(`${AC[2]} a planted library that skips the corner test cuts a corner and fails nav.reach with a crossing, naming the segment`, async () => {
    const lv = await roomsLevel();
    const p = pairsItem({ graph: lv.graph, pairs: lv.pairs, module: `lib:${PLANTS.corner}`, kinds: lv.kinds, funnel: true });
    const n = navlib();
    const planted = plantedLink(n, 'corner');
    const b = bakeOne(pairsPiece(p, [planted.link], [planted.pack], planted.assets), p.steps, 'path and the planted funnel');
    const ways = waysAt(b, p.n);
    const r = reach(lv, b);
    expect(r['verdict'], `nav.reach fails a cut corner: ${show(r)}`).toBe('FAIL');
    const crossings = crossingsOf(r);
    expect(crossings.length, 'at least one crossing').toBeGreaterThan(0);
    for (const c of crossings) {
      const i = arrays(p.n).indexOf(String(c['array']));
      expect(i >= 0 && Number.isInteger(c['step']) && Number.isInteger(c['segment']) && Number(c['segment']) < ways[i]!.length - 1, `the crossing names a funnelled array, its step and one of its segments: ${show(c)}`).toBe(true);
    }
  }, TIMEOUT);
});
