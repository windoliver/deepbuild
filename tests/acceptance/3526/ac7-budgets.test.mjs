import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { validateBudgets } from '../../../scripts/benchmark.mjs';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';
import { HERE, ID, REPO, granted, mergeBase } from './helpers.mjs';

const FRAMES = ['canvas-look-frames', 'canvas-patch-settled'];

function namingTasks() {
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json')));
  validateBudgets(current, JSON.parse(budgetsTextAt(REPO, mergeBase())));
  return current.tasks.filter(({ criteria }) => criteria?.includes(ID.ac7)).map(({ id }) => id);
}

function baseCheckout() {
  if (!process.env.DEEP_3526_BASE) assert.fail(`BLOCKED: set DEEP_3526_BASE to a checkout of the merge base (git merge-base HEAD origin/main) with npm ci run in it; no timing was taken`);
  const base = resolve(process.env.DEEP_3526_BASE);
  const missing = ['benchmarks/budgets.json', 'scripts/benchmark.mjs', 'node_modules'].filter((path) => !existsSync(join(base, path)));
  if (missing.length) assert.fail(`BLOCKED: DEEP_3526_BASE lacks ${missing.join(', ')}; run npm ci there`);
  return base;
}

const STATUS_ORDER = ['FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE'];

describe(`${ID.ac7} budgets against the merge base: frames take no longer and a taste card's first paint is no later`, () => {
  test(`${ID.ac7} canvas-look-frames, canvas-patch-settled and a task timing a taste card's first paint each name this criterion, their merge-base budgets unchanged, so the budget window measures it`, { timeout: 120_000 }, () => {
    const named = namingTasks();
    const missing = FRAMES.filter((id) => !named.includes(id));
    assert.deepEqual(missing, [], `benchmarks/budgets.json's ${missing.join(' and ')} name ${ID.ac7} in criteria; the tasks naming it are ${JSON.stringify(named)}`);
    assert.ok(named.some((id) => !FRAMES.includes(id)), `a task besides ${FRAMES.join(' and ')} names ${ID.ac7}, timing a taste card's first paint; the tasks naming it are ${JSON.stringify(named)}`);
  });

  test(`${ID.ac7} on a reference Mac each task naming this criterion takes no longer a frame and paints no later than on the merge base, judged as the budget window judges it`, { timeout: 48 * 3_600_000 }, () => {
    const base = baseCheckout();
    const ids = [...new Set([...FRAMES, ...namingTasks()])];
    const misses = [];
    for (const id of ids) {
      const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), id, base]);
      const line = (run.stdout ?? '').trim().split('\n').reverse().find((text) => text.startsWith('{"id"'));
      if (!line) {
        misses.push({ id, what: 'run', status: 'BLOCKED', reason: `measure.mjs exited ${run.status}: ${String(run.stderr).slice(-1500)}` });
        continue;
      }
      const { verdicts } = JSON.parse(line);
      for (const verdict of verdicts) console.log(`${ID.ac7} ${id} ${verdict.what}: ${verdict.status}${verdict.runs ? ` ${JSON.stringify(verdict.runs)} against ${verdict.limit}` : ''}${verdict.reason ? `: ${verdict.reason}` : ''}`);
      misses.push(...verdicts.filter(({ status }) => status !== 'PASS').map((verdict) => ({ id, ...verdict })));
    }
    if (!misses.length) return;
    const worst = STATUS_ORDER.find((status) => misses.some((miss) => miss.status === status)) ?? 'INCONCLUSIVE';
    assert.fail(`${worst}: ${misses.map(({ id, what, status, reason }) => `${id} ${what} ${status}${reason ? `: ${reason}` : ''}`).join('; ')}`);
  });
});
