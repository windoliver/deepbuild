import { beforeAll, describe, expect, test } from 'vitest';
import { CANVAS_STEPS, LOGIC_THREADS, REPLAYED_STEPS, canvasRun, debugShow, replayRun, threadProblems, type BudgetClass, type Json, type Threads, type Verdict } from './helpers.ts';

beforeAll(() => { debugShow(); }, 90 * 60_000);

interface Path { path: string; run: (verdict: Verdict, budgetClass: BudgetClass) => Promise<Threads & { hashes: Json[] }>; steps: number }
const CANVAS: Path = { path: 'the canvas', run: canvasRun, steps: CANVAS_STEPS.length };
const REPLAY: Path = { path: 'the replay', run: replayRun, steps: REPLAYED_STEPS };

describe.each<[BudgetClass, number, Path]>([
  ['showpiece', 4, CANVAS], ['showpiece', 4, REPLAY], ['figure', 1, CANVAS], ['figure', 1, REPLAY],
])('%s', (budgetClass, threads, { path, run, steps }) => {
  test(`${LOGIC_THREADS} under the worker_buffers verdict ${path} of a presented ${budgetClass} runs its parallel item's blocks on ${threads} logic thread${threads === 1 ? '' : 's'}, with the step hashes it has under one_instance`, async () => {
    const one = await run('one_instance', budgetClass);
    const workers = await run('worker_buffers', budgetClass);
    expect(new Set(one.hashes.filter((hash) => typeof hash === 'string')).size, `${path} hashes each of ${steps} steps, and no two alike`).toBe(steps);
    expect(workers.hashes).toEqual(one.hashes);
    expect(threadProblems(one, 1, `${path} of a ${budgetClass} under one_instance`)).toEqual([]);
    expect(threadProblems(workers, threads, `${path} of a ${budgetClass} under worker_buffers`)).toEqual([]);
  });
});

test(`${LOGIC_THREADS} a presented figure planted to step on 4 threads is refused, naming the 4`, async () => {
  const planted = await replayRun('worker_buffers', 'figure', { threads: 4 });
  expect(threadProblems(planted, 1, 'a figure planted on 4 threads').join('\n')).toContain('ran its blocks on 4 logic threads, not 1');
});
