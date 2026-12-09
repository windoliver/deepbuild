import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
import { leastCost } from './graphs.ts';
import { AC, INTERFACE, PLANTS, bakeOne, claimRefusal, navlib, plantedLink } from './helpers.ts';
import { blocksLevel, gateNodes, roomsLevel, type Level } from './levels.ts';
import { foundAt, mismatches, pairsItem, pairsPiece } from './runs.ts';

prebuild(() => { logicBin(); });

async function onLevel(lv: Level): Promise<string[]> {
  const p = pairsItem({ graph: lv.graph, pairs: lv.pairs, module: INTERFACE, kinds: lv.kinds });
  const n = navlib();
  const b = bakeOne(pairsPiece(p, [n.ref], [], n.assets), p.steps, `path over ${lv.name}`);
  return mismatches(lv.graph, lv.pairs, foundAt(b, p.n), { kinds: lv.kinds }).map((m) => `${lv.name}, ${m}`);
}

describe(`${AC[1]} path gives the least-cost route between 50 seeded pairs, around a blocked doorway too, and a planted 1.5× heuristic fails`, () => {
  it(`${AC[1]} on #183's 12 × 12 m level and the three-block level, path between 50 seeded pairs gives a route whose cost is the least within 1e-6 m and whose node list walks it`, async () => {
    const wrong = [...await onLevel(await roomsLevel()), ...await onLevel(await blocksLevel())];
    expect(wrong, `every pair's route:\n  ${wrong.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} with an overlay blocking #183's gate, path and the least-cost search both go the same way around or both find none`, async () => {
    const lv = await roomsLevel();
    const gate = gateNodes(lv.graph);
    const blocked = new Set(gate);
    const none = lv.pairs.filter((x) => !leastCost(lv.graph, x.a, x.b, { kinds: lv.kinds, blocked })).length;
    expect([gate.length > 0, none > 0, none < lv.pairs.length], `the gate holds nodes, and blocking it leaves ${none} of the pairs with no route and the rest with one`).toEqual([true, true, true]);
    const p = pairsItem({ graph: lv.graph, pairs: lv.pairs, module: INTERFACE, kinds: lv.kinds, blocked: gate });
    const n = navlib();
    const b = bakeOne(pairsPiece(p, [n.ref], [], n.assets), p.steps, 'path with the gate blocked');
    const wrong = mismatches(lv.graph, lv.pairs, foundAt(b, p.n), { kinds: lv.kinds, blocked });
    expect(wrong, `with the gate blocked:\n  ${wrong.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a planted library whose heuristic is 1.5 × the straight line returns a costlier route on at least one pair and fails, naming the pair and both costs`, async () => {
    const lv = await roomsLevel();
    const p = pairsItem({ graph: lv.graph, pairs: lv.pairs, module: `lib:${PLANTS.heuristic}`, kinds: lv.kinds });
    const n = navlib();
    const planted = plantedLink(n, 'heuristic');
    const b = bakeOne(pairsPiece(p, [planted.link], [planted.pack], planted.assets), p.steps, 'path with the planted heuristic');
    const dearer = foundAt(b, p.n).flatMap((f, i) => {
      const want = leastCost(lv.graph, lv.pairs[i]!.a, lv.pairs[i]!.b, { kinds: lv.kinds })!;
      return f.count > 0 && f.cost > want.cost + 1e-6 ? [`pair ${i}: ${f.cost} against ${want.cost}`] : [];
    });
    expect(dearer.length, `the planted heuristic returns a costlier route on at least one pair: ${dearer.join('; ')}`).toBeGreaterThan(0);
    const named = claimRefusal(n, 'heuristic');
    expect([Number.isInteger(named['pair']), typeof named['expected'], typeof named['actual']], `the refusal names the pair and both costs: ${show(named)}`).toEqual([true, 'number', 'number']);
    expect(Number(named['actual']), 'the planted route\'s cost is above the least').toBeGreaterThan(Number(named['expected']) + 1e-6);
  }, TIMEOUT);
});
