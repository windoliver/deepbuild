import { expect, test } from 'vitest';
import { CORES, load, named, under } from './helpers.ts';
import { WorkRun, type Planned } from './in-process.ts';

const LIVE = 10;
const ISSUES = 500;
const BOUND_MS = 50;
const tenGlobs = (glob: (j: number) => string): string[] => Array.from({ length: 10 }, (_, j) => glob(j));
const plannedPaths = (n: number): string[] => {
  if (n <= LIVE) return tenGlobs((j) => `packages/live-${n}/src/part-${j}/**`);
  const own = tenGlobs((j) => `packages/shop-${n}/src/area-${j}/*.ts`);
  return n === ISSUES ? own : [`packages/live-${(n % LIVE) + 1}/src/part-${n % 10}/file-${n}.ts`, ...own.slice(1)];
};
const numbers = Array.from({ length: ISSUES }, (_, i) => i + 1);

async function pickBesideTenLive(issues: Planned[]): Promise<{ picked: number | undefined; ms: number; row: string }> {
  const run = await WorkRun.open(issues, LIVE);
  await run.pass();
  await run.pass();
  expect(run.live()).toEqual(numbers.slice(0, LIVE));
  run.atOnce = LIVE + 1;
  const began = performance.now();
  await run.pass();
  const pick = run.starts[LIVE];
  return { picked: pick?.issue, ms: (pick?.at ?? Infinity) - began, row: await run.rowOf(LIVE + 1) };
}

test(named(6), async (ctx) => {
  const unplanned = await pickBesideTenLive(numbers.map((n) => ({ n })));
  const loadThen = load();
  const planned = await pickBesideTenLive(numbers.map((n) => ({ n, paths: plannedPaths(n) })));
  const status = under(planned.ms, BOUND_MS, loadThen);
  const reading = `picking the next of ${ISSUES} issues of 10 globs each beside ${LIVE} live attempts took ${planned.ms.toFixed(1)} ms, and ${unplanned.ms.toFixed(1)} ms on the same set with no planned paths, as the merge base picks, at a 1-minute load of ${loadThen.toFixed(1)} on ${CORES} cores: ${status}`;
  console.log(reading);

  expect(unplanned.picked, 'with no planned paths the lowest number is next, as on the merge base').toBe(LIVE + 1);
  expect(planned.picked, `every ready issue but #${ISSUES} shares a path with a live attempt, so #${ISSUES} is next; #${LIVE + 1}'s row reads ${planned.row}`).toBe(ISSUES);
  if (status === 'INCONCLUSIVE') ctx.skip(reading);
  expect(status).toBe('PASS');
}, 600_000);
