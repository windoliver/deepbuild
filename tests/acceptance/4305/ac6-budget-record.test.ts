import { describe, expect, it } from 'vitest';
import { CRITERIA, PLAY_TASK, none, recordFailures, taskEntry } from './helpers.ts';

const ID = CRITERIA[6];

describe(`${ID} the play bake's task is in benchmarks/budgets.json with its first reading, its machine and its load`, () => {
  it(`${ID} ${PLAY_TASK.id} is recorded for the budget window, and its initialReason gives the first reading, the machine and the load`, async () => {
    none(await recordFailures(PLAY_TASK, ID), `benchmarks/budgets.json records ${PLAY_TASK.id} for the budget window`);
    const reason = String(taskEntry(PLAY_TASK.id)?.['initialReason'] ?? '');
    expect(/\d+(\.\d+)?\s*(MB|GB)/.test(reason), `the reason gives the first reading's memory: ${reason}`).toBe(true);
    expect(/Mac\d+,\d+/.test(reason), `the reason names the machine: ${reason}`).toBe(true);
    expect(/\bload\b[^.]*\d/i.test(reason), `the reason gives the load: ${reason}`).toBe(true);
  });
});
