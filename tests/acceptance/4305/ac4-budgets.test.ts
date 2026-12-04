import { describe, expect, it } from 'vitest';
import { CRITERIA, PLAY_TASK, TIMEOUT, inconclusive, isObject, judgeTask, load, show, standing, taskEntry } from './helpers.ts';

const ID = CRITERIA[4];

describe(`${ID} play's bake of the drop, on the reference Mac at rest: under 500 MB, at most 2 times the no-series bake, under 300 MB at 600 steps`, () => {
  it(`${ID} the task ${PLAY_TASK.id} holds the three bounds, and on a reference Mac at rest its judge passes play_bake_peak_mb under 500, play_bake_ratio at most 2 and play_bake_600_peak_mb under 300`, async () => {
    const start = load();
    const entry = taskEntry(PLAY_TASK.id);
    expect(entry, `benchmarks/budgets.json holds the task ${PLAY_TASK.id} the budget is judged by`).toBeDefined();
    expect(entry!['targets'], `${PLAY_TASK.id}'s targets are the issue's three bounds`).toEqual(PLAY_TASK.targets);
    const here = await standing({ start, end: load() });
    if (here.status !== 'PASS') inconclusive(`the budgets are judged only on a reference Mac at rest: ${here.reason}`);
    const judged = await judgeTask(PLAY_TASK);
    const targets = isObject(judged['targets']) ? judged['targets'] : {};
    expect(Object.keys(targets).sort(), `the task's judge judges every target: ${show(judged)}`).toEqual(Object.keys(PLAY_TASK.targets).sort());
    expect(judged['status'], `the task's judge: ${show(judged)}`).not.toBe('FAIL');
    expect(judged['status'], `the task's judge: ${show(judged)}`).not.toBe('BLOCKED');
    if (judged['status'] !== 'PASS') inconclusive(`the task's judge reads ${String(judged['status'])}: ${show(judged)}`);
  }, 2 * TIMEOUT);
});
