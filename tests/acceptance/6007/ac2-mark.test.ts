import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
import { AC, runScript, type Use } from './helpers.ts';
import { markLayouts } from './layouts.ts';
import { ASK, type Frame } from './programs.ts';
import { between } from './reference.ts';
import { rulesOf } from './rules.ts';

prebuild(() => { logicBin(); });

const RULES = rulesOf(10), SIDE = RULES.per_side, LAYOUTS = markLayouts(RULES, 100), WITHIN = 1e-6;
interface Marked { layout: number; total: number; marks: number[] }
function marked(use: Use): Marked[] {
  const frames = LAYOUTS.map(({ units }): Frame => ({ ask: ASK.mark, units, marking: 1 }));
  const { total, marks } = runScript({ rules: RULES, frames, use }, `100 layouts on ${use}`, ['total', 'marks']);
  return LAYOUTS.map((_, layout) => ({ layout, total: total[layout]![0]!, marks: marks[layout]!.slice(0, SIDE) }));
}
const longerThanLeast = (all: Marked[]): string[] => all.filter((m) => Math.abs(m.total - LAYOUTS[m.layout]!.least) > WITHIN).map((m) => `layout ${m.layout}: total ${m.total} m, the least over every assignment is ${LAYOUTS[m.layout]!.least} m`);

describe(`${AC[2]} team.mark's assignment has the least total distance`, () => {
  it(`${AC[2]} on 100 seeded 10 against 10 layouts, the total equals a search over every assignment within 1e-6 m, and the marks written are an assignment of that total`, () => {
    const all = marked('reference');
    none(longerThanLeast(all), 'a total that is not the least');
    none(all.flatMap(({ layout, total, marks }) => {
      const { units } = LAYOUTS[layout]!;
      const walked = marks.reduce((sum, to, i) => sum + (units[to] ? between(units[i]!, units[to]!) : NaN), 0);
      const each = new Set(marks.filter((to) => to >= SIDE && to < 2 * SIDE)).size === SIDE;
      return each && Math.abs(walked - total) <= WITHIN ? [] : [`layout ${layout}: marks ${marks.join(' ')} walk ${walked} m, and the total says ${total} m`];
    }), 'marks that are not the total\'s assignment');
  }, TIMEOUT);

  it(`${AC[2]} a planted greedy assignment exceeds the least total on at least one layout and fails, naming the layout and both totals`, () => {
    const all = marked('marksGreedy');
    const longer = all.filter((m) => m.total > LAYOUTS[m.layout]!.least + WITHIN);
    expect(longer.length, 'some layout\'s greedy total is longer').toBeGreaterThan(0);
    const { layout, total } = longer[0]!;
    expect(longerThanLeast(all)[0], 'the failure names the layout and both totals').toBe(`layout ${layout}: total ${total} m, the least over every assignment is ${LAYOUTS[layout]!.least} m`);
  }, TIMEOUT);
});
