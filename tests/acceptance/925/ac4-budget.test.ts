import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, onHost, prebuild, show, type Bake } from '../190/helpers.ts';
import { OPEN_GRID, openGrid } from './graphs.ts';
import { AC, INTERFACE, PLANTS, at, bakeOne, claimRefusal, navlib, nums, plantedLink } from './helpers.ts';
import { ID, foundAt, pairsItem, pairsPiece } from './runs.ts';

prebuild(() => { logicBin(); });

const BUDGET = 500;
const STEPS = 21;
const pair = () => {
  const g = openGrid();
  return { g, pairs: [{ from: OPEN_GRID.from, to: OPEN_GRID.to, a: 0, b: g.nodes.length - 1 }] };
};
const doneAt = (b: Bake): number | undefined => b.steps.find((s) => nums(at(b, ID, s.step)['done'])[0] === 1)?.step;

describe(`${AC[4]} a budgeted path splits its search across steps under the fuel ceiling, and a library that ignores the budget fails`, () => {
  it(`${AC[4]} a path call with a budget of 500 nodes on a 10,000-node grid finishes within 20 steps with the same route as one unbudgeted call, and no step passes the item's fuel ceiling`, () => {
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
    const [r] = onHost([{ call: 'budget', piece: pieceSplit, track: [], steps: STEPS, fuel_share: 1, on: ['app', 'web'] }]);
    expect([r!['ok'], r!['kind'], r!['verdict'], r!['failures']], `logic.budget passes every step of the budgeted search: ${show(r)}`).toEqual([true, 'logic.budget', 'PASS', []]);
  }, TIMEOUT);

  it(`${AC[4]} a planted library that ignores the budget passes the ceiling and fails with over_budget, naming the step`, () => {
    const { g, pairs } = pair();
    const split = pairsItem({ graph: g, pairs, module: `lib:${PLANTS.budget}`, kinds: 1, budget: BUDGET });
    const n = navlib();
    const planted = plantedLink(n, 'budget');
    const b = bakeOne(pairsPiece(split, [planted.link], [planted.pack], planted.assets), STEPS, 'the planted search');
    expect(doneAt(b), 'the planted library ignores the budget and ends the whole search in step 0').toBe(0);
    const named = claimRefusal(n, 'budget');
    expect([named['code'], Number.isInteger(named['step'])], `the refusal is over_budget and names the step: ${show(named)}`).toEqual(['over_budget', true]);
  }, TIMEOUT);
});
