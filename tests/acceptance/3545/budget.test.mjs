import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ID, NODE, REPO } from './helpers.mjs';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const TASKS = ['record-append-20k', 'record-replay-100k'];
const git = (...args) => execFileSync('/usr/bin/git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

test(`${ID.budget} AC6: record-append-20k and record-replay-100k name this criterion for the budget window, keep the merge base's command and margin, and run`, { timeout: 1_800_000 }, async () => {
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json')));
  let base;
  try {
    base = JSON.parse(budgetsTextAt(REPO, git('merge-base', 'HEAD', 'origin/main').trim()));
  } catch (error) {
    throw Error(`BLOCKED: the merge base's budgets can't be read (git merge-base HEAD origin/main, git show): ${String(error.stderr ?? error.message).slice(-600)}`);
  }
  const { validateBudgets } = await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);
  let refused = '';
  try {
    validateBudgets(current, base);
  } catch (error) {
    refused = error.message;
  }
  assert.equal(refused, '', "benchmarks/budgets.json is refused against the merge base's budgets");
  for (const id of TASKS) {
    const task = current.tasks.find((t) => t.id === id);
    const before = base.tasks.find((t) => t.id === id);
    if (!before) throw Error(`BLOCKED: the merge base's budgets hold no task ${id} to compare with`);
    assert.deepEqual(task && { command: task.command, margin: task.margin }, { command: before.command, margin: before.margin }, `the task ${id} does not keep the merge base's command and margin, so its 20 samples a side would not compare like with like`);
    assert.ok((task.criteria ?? []).includes(ID.budget), `the task ${id} of benchmarks/budgets.json does not name ${ID.budget} in its criteria, so no budget window's record of it proves this criterion: it names ${JSON.stringify(task.criteria ?? [])}`);
  }
  for (const id of TASKS) {
    const [command, ...args] = current.tasks.find((t) => t.id === id).command;
    let failed = '';
    try {
      execFileSync(command === 'node' ? NODE : command, args, { cwd: REPO, stdio: 'pipe', maxBuffer: 1 << 26 });
    } catch (error) {
      failed = String(error.stderr ?? error.message).slice(-1500);
    }
    assert.equal(failed, '', `the task ${id} does not run and exit 0`);
  }
});
