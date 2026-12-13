import { describe, expect, it, type TestContext } from 'vitest';
import { loadavg } from 'node:os';
import { physicsBin } from '../2009/helpers.ts';
import { environmentProblem } from '../3569/helpers.ts';
import { bigLevel, gridParams as level183Params, type V3 } from '../183/level.ts';
import { physicsWith } from '../271/base.ts';
import { readNav } from '../271/graph.ts';
import { basePhysicsBin, baseNavEntry } from './base.ts';
import { AC, TIMEOUT, bakeNav, levelReach, prebuild, runTool, show } from './helpers.ts';
import { patchLevel, patchParams } from './level.ts';

prebuild();

const READINGS = 5;
const lane = (c: number, r: number): V3 => [1.35 + c * 1.1, 0, 1.35 + r * 1.1];
const STARTS = Array.from({ length: 10 }, (_, k) => lane(2 * k, 0));
const GOALS = Array.from({ length: 10 }, (_, k) => lane(2 * k + 20, 40));
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const spread = (xs: number[]): number => (Math.max(...xs) - Math.min(...xs)) / Math.max(Math.min(...xs), 1e-9);

async function tagsArePresent(): Promise<void> {
  await bakeNav(patchParams(), patchLevel(), 2);
}

function judgeAgainstBase(ctx: TestContext, what: string, ours: number[], theirs: number[]): void {
  const margin = Math.max(0.05, spread(ours), spread(theirs));
  const text = `${what}: ours ${ours.map((x) => x.toFixed(1)).join(', ')} ms against the merge base's ${theirs.map((x) => x.toFixed(1)).join(', ')} ms, margin ${(margin * 100).toFixed(0)}%, one-minute load ${loadavg()[0]!.toFixed(1)}`;
  console.log(`${AC[6]} ${text}`);
  const problem = environmentProblem();
  if (problem) { ctx.skip(`INCONCLUSIVE ${text}: this machine can't judge a timing now (${problem}); this is not a pass`); return; }
  expect(median(ours), `FAIL ${text}`).toBeLessThanOrEqual(median(theirs) * (1 + margin));
}

describe(`${AC[6]} budgets against the merge base: a bake without tags or shapes and nav.reach without level cost what they did`, () => {
  it(`${AC[6]} with tags baked as nav.graph@2, the 2,000-shape level baked without tags or shapes takes the merge base's time within the larger of 5% and the five runs' spread`, async (ctx) => {
    await tagsArePresent();
    const w = bigLevel();
    const base = baseNavEntry();
    const [ours, theirs]: [number[], number[]] = [[], []];
    for (let i = 0; i < READINGS; i++) {
      const a = await runTool(level183Params(), w);
      const b = await runTool(level183Params(), w, undefined, base);
      expect([a.refused, b.refused], 'both tools bake the level').toEqual([null, null]);
      expect(a.outputs['graph']!.equals(b.outputs['graph']!), 'both write the same nav.graph@1').toBe(true);
      ours.push(a.ms);
      theirs.push(b.ms);
    }
    judgeAgainstBase(ctx, 'the bake of 2,000 shapes without tags or shapes', ours, theirs);
  }, TIMEOUT);

  it(`${AC[6]} with tags baked as nav.graph@2, nav.reach without level over 10 starts and 10 goals on the level's nav.graph@1 takes no more time than the merge base's`, async (ctx) => {
    await tagsArePresent();
    const w = bigLevel();
    const g = readNav((await runTool(level183Params(), w)).outputs['graph']!);
    expect(g.version, 'without tags or links the graph is nav.graph@1').toBe(1);
    const call = levelReach({ world: w, graph: g, starts: STARTS, goals: GOALS });
    const [mine, base] = [physicsBin(), basePhysicsBin()];
    const timed = (bin: string): number => {
      const [r] = physicsWith(bin, [call]);
      expect(r!['verdict'], `${bin} passes the 100 pairs: ${show(r, 400)}`).toBe('PASS');
      expect(typeof r!['ms'], 'nav.reach reports its own time, ms').toBe('number');
      return Number(r!['ms']);
    };
    const [ours, theirs]: [number[], number[]] = [[], []];
    for (let i = 0; i < READINGS; i++) { ours.push(timed(mine)); theirs.push(timed(base)); }
    judgeAgainstBase(ctx, 'nav.reach without level over 10 starts and 10 goals on nav.graph@1', ours, theirs);
  }, TIMEOUT);
});
