import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';
import { AC, REPO, TIMEOUT, bench, criterion, show, type JsonObject } from './helpers.ts';

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GIT_DIR' && k !== 'GIT_WORK_TREE'));

describe(`${AC[7]} the compile budget's task`, () => {
  it(`${AC[7]} a budget task names this criterion with a 50 ms compile_ms target, and the lane's validator accepts it against the merge base`, async () => {
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: JsonObject[] };
    const tasks = current.tasks.filter((t) => Array.isArray(t['criteria']) && (t['criteria'] as string[]).includes(criterion(7)));
    expect(tasks.length, `benchmarks/tasks has one task proving ${criterion(7)}`).toBe(1);
    expect(tasks[0]!['targets'], `the task holds the issue's number, 50 ms to compile 2,048 inlined steps: ${show(tasks[0])}`).toEqual({ compile_ms: 50 });
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = budgetsShownAt(REPO, mergeBase.stdout.trim()) as { status: number; stdout: string; stderr: string };
    expect(base.status, `the merge base's budgets: ${base.stderr}`).toBe(0);
    const b = await bench();
    expect(() => b.validateBudgets(current, JSON.parse(base.stdout)), 'the lane\'s validator accepts the budgets against the merge base\'s').not.toThrow();
  }, TIMEOUT);
});
