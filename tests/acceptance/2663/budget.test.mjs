import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CRITERION = '#2663.d5ea6402';
const TASK = 'media-soak';
const BUDGETS = 'benchmarks/budgets.json';

const blocked = (why) => {
  throw Error(`BLOCKED: ${why}`);
};

function mergeBase() {
  const run = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  const sha = (run.stdout ?? '').trim();
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) blocked(`the merge base can't be read (git merge-base HEAD origin/main): ${run.stderr ?? run.error?.message}`);
  return sha;
}

test("AC5 #2663.d5ea6402 media-soak in benchmarks/budgets.json names this criterion, so the budget window compares its peak and its instructions retired with the merge base's, and keeps the merge base's command, margin, limits and targets", async () => {
  const current = JSON.parse(budgetsText(join(REPO, BUDGETS)));
  const base = JSON.parse(budgetsTextAt(REPO, mergeBase()));
  const { validateBudgets } = await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href);
  let refused = '';
  try {
    validateBudgets(current, base);
  } catch (error) {
    refused = error.message;
  }
  assert.equal(refused, '', `${BUDGETS} is valid against the merge base's budgets`);
  const before = base.tasks.find((each) => each.id === TASK);
  if (!before) blocked(`the merge base's budgets hold no task ${TASK} to compare with`);
  const task = current.tasks.find((each) => each.id === TASK);
  const numbers = ({ command, margin, limits, targets } = {}) => ({ command, margin, limits, targets });
  assert.deepEqual(numbers(task), numbers(before), `the task ${TASK} keeps the merge base's command, margin, limits and targets, so its two sides run the same soak`);
  assert.ok((task.criteria ?? []).includes(CRITERION), `the task ${TASK} of ${BUDGETS} names ${CRITERION} in its criteria, so the budget window's record of it, its peak bytes and instructions retired against the merge base's, proves the criterion: it names ${JSON.stringify(task.criteria ?? [])}`);
});
