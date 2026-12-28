import { describe, expect, it, type TestContext } from 'vitest';
import { loadavg } from 'node:os';
import { environmentProblem, judge } from '../3569/helpers.ts';
import { AC, TIMEOUT, bake, bakeLogic, bakeRun, logicPiece, passedWrong, physics, prebuild, reachCall, show } from './helpers.ts';
import { bigLevel, gridParams, pillars, type V3 } from './level.ts';
import { searchedPath } from './paths.ts';

prebuild();

const READINGS = 5;
const MIB = 1024 * 1024;
const lane = (c: number, r: number): V3 => [1.35 + c * 1.1, 0, 1.35 + r * 1.1];
const STARTS = Array.from({ length: 10 }, (_, k) => lane(2 * k, 0));
const GOALS = Array.from({ length: 10 }, (_, k) => lane(2 * k + 20, 40));
const meshParams = () => { const { form: _f, ...rest } = gridParams(); return rest; };

function gate(ctx: TestContext, what: string, reading: number, limit: number): void {
  const problem = environmentProblem();
  console.log(`${AC[11]} a reading, not a result: ${what} took ${reading.toFixed(1)} ms against ${limit} ms at a one-minute load of ${loadavg()[0]!.toFixed(1)}; the merge base has no navigate job to compare with`);
  if (problem) ctx.skip(`INCONCLUSIVE ${what}: this machine can't judge a timing now (${problem}), so ${reading.toFixed(1)} ms is a reading; this is not a pass`);
}

describe(`${AC[11]} budgets on the reference Mac: the bake of 2,000 shapes, the mesh form's size and nav.reach's time`, () => {
  it(`${AC[11]} baking a 50 × 50 m level of 2,000 static shapes at 0.1 m takes under 10 s on one core, with its mesh form under 1 MiB`, async (ctx) => {
    expect(pillars().count, 'the level holds 2,000 static shapes').toBe(2000);
    const w = bigLevel();
    const once = await bakeRun(meshParams(), w, undefined, true);
    const graph = once.outputs['graph'];
    expect(graph, 'the job writes the mesh form').toBeDefined();
    expect(graph!.length, `the mesh form is under 1 MiB: ${graph!.length} bytes`).toBeLessThan(MIB);
    expect(once.cpuMs, 'the bake\'s CPU time is read').not.toBeNull();
    expect(once.cpuMs!, `the bake runs on one core: its CPU time, ${once.cpuMs} ms, is no more than its wall time, ${once.ms.toFixed(0)} ms`).toBeLessThanOrEqual(once.ms * 1.05 + 50);
    gate(ctx, 'the bake of 2,000 shapes', once.ms, 10_000);
    const runs = [once.ms];
    for (let i = 1; i < READINGS; i++) runs.push((await bakeRun(meshParams(), w, undefined, true)).ms);
    judge(ctx, 'the bake of 2,000 shapes, ms', runs, 10_000);
  }, TIMEOUT);

  it(`${AC[11]} nav.reach over 10 starts, 10 goals and 10 stored paths takes under 200 ms`, async (ctx) => {
    const w = bigLevel();
    const g = await bake(gridParams(), w);
    const paths = STARTS.map((s, k) => searchedPath(g, s, GOALS[k]!));
    const writes = Object.fromEntries(paths.map((p, k) => [`path_${k}`, { type: 'vec3' as const, count: p.length }]));
    const { bake: baked } = bakeLogic(logicPiece({ id: 'walkers', writes, init: Object.fromEntries(paths.map((p, k) => [`path_${k}`, p])), assets: [] }), 2);
    const call = reachCall({ world: w, graph: g, starts: STARTS, goals: GOALS, paths: paths.map((_, k) => `walkers.path_${k}`), bake: baked });
    const timed = (): number => {
      const [r] = physics([call]);
      expect(passedWrong(r!, 'the 50 × 50 m level'), 'nav.reach passes the 100 pairs and 10 paths').toEqual([]);
      expect(typeof r!['ms'], `nav.reach reports its own time, ms: ${show(r, 400)}`).toBe('number');
      return Number(r!['ms']);
    };
    const once = timed();
    gate(ctx, 'nav.reach over 10 starts, 10 goals and 10 paths', once, 200);
    const runs = [once];
    for (let i = 1; i < READINGS; i++) runs.push(timed());
    judge(ctx, 'nav.reach over 10 starts, 10 goals and 10 paths, ms', runs, 200);
  }, TIMEOUT);
});
