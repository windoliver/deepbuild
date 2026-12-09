import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, obj, onHost, prebuild, show, type Bake, type JsonObject } from '../190/helpers.ts';
import { OPEN_GRID, openGrid } from '../925/graphs.ts';
import { AC, INTERFACE, PLANTS, at, bakeOne, navlib, nums, plantedLink } from '../925/helpers.ts';
import { ID, foundAt, pairsItem, pairsPiece } from '../925/runs.ts';

prebuild(() => { logicBin(); });

const BUDGET = 500;
const STEPS = 21;
const HOSTS = ['app', 'web'];
const pair = () => {
  const g = openGrid();
  return { g, pairs: [{ from: OPEN_GRID.from, to: OPEN_GRID.to, a: 0, b: g.nodes.length - 1 }] };
};
const doneAt = (b: Bake): number | undefined => b.steps.find((s) => nums(at(b, ID, s.step)['done'])[0] === 1)?.step;
const budgetOn = (piece: JsonObject): JsonObject => {
  const [r] = onHost([{ call: 'budget', piece, track: [], steps: STEPS, fuel_share: 1, on: HOSTS }]);
  return r!;
};
const blockedHosts = (r: JsonObject): string[] => ((r['blocked'] ?? []) as JsonObject[]).map((b) => String(b['host']));
const failuresOf = (r: JsonObject, rule: string): JsonObject[] => ((r['failures'] ?? []) as JsonObject[]).filter((f) => f['rule'] === rule);

describe(`${AC[4]} a budgeted path splits its search across steps under the item's fuel ceiling on each host`, () => {
  it(`${AC[4]} a path call with a budget of 500 nodes on a 10,000-node grid finishes within 20 steps with the same route as one unbudgeted call, and no step passes the item's fuel ceiling in the app or the web player`, () => {
    const { g, pairs } = pair();
    expect(g.nodes.length, 'the grid holds 10,000 nodes').toBe(10_000);
    const split = pairsItem({ graph: g, pairs, module: INTERFACE, kinds: 1, budget: BUDGET });
    const whole = pairsItem({ graph: g, pairs, module: INTERFACE, kinds: 1, budget: 0 });
    const n = navlib();
    const pieceSplit = pairsPiece(split, [n.ref], [], n.assets);
    const b = bakeOne(pieceSplit, STEPS, 'the budgeted search');
    const one = bakeOne(pairsPiece(whole, [n.ref], [], n.assets), 1, 'the unbudgeted search');
    const done = doneAt(b);
    expect(done !== undefined && done < 20, `the budgeted search ends within 20 steps (steps 0 to 19): it ends at ${done}`).toBe(true);
    const [mine] = foundAt(b, 1, done);
    const [whole1] = foundAt(one, 1, 0);
    expect(mine!.count, 'the budgeted search finds a route').toBeGreaterThan(0);
    expect([mine!.nodes, mine!.cost], 'the same route and cost as one unbudgeted call').toEqual([whole1!.nodes, whole1!.cost]);
    const r = budgetOn(pieceSplit);
    expect([r['ok'], r['kind']], `logic.budget reads the budgeted search's bake: ${show(r)}`).toEqual([true, 'logic.budget']);
    const row = obj(obj(obj(r['report'], 'report')['items'], 'report.items')[ID], `report.items.${ID}`);
    const worst = Number(row['fuel']);
    const ceiling = obj(row['ceiling'], `report.items.${ID}.ceiling`);
    expect([worst > 0, ...HOSTS.map((h) => worst <= Number(ceiling[h]))], `the busiest step's fuel is measured and at or under the item's ceiling on app and web: ${show(row)}`).toEqual([true, true, true]);
    expect(r['failures'], `no step of the budgeted search fails logic.budget on app or web: ${show(r)}`).toEqual([]);
    expect([r['verdict'], blockedHosts(r)], `the web player's timed run hasn't run on this base, so logic.budget reads BLOCKED for web alone, never PASS: ${show(r)}`).toEqual(['BLOCKED', ['web']]);
  }, TIMEOUT);

  it(`${AC[4]} a planted library that ignores the budget passes the item's fuel ceiling, and logic.budget fails naming the step`, () => {
    const { g, pairs } = pair();
    const split = pairsItem({ graph: g, pairs, module: `lib:${PLANTS.budget}`, kinds: 1, budget: BUDGET });
    const n = navlib();
    const planted = plantedLink(n, 'budget');
    const r = budgetOn(pairsPiece(split, [planted.link], [planted.pack], planted.assets));
    const over = failuresOf(r, 'ceiling').filter((f) => f['item'] === ID && Number.isInteger(f['step']));
    expect([r['verdict'], over.length > 0], `logic.budget fails the planted search with a ceiling failure naming its item and step: ${show(r)}`).toEqual(['FAIL', true]);
  }, TIMEOUT);
});
