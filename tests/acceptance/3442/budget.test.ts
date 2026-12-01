import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CRITERIA, REPO, blocked } from './helpers.ts';

interface Task { id: string; command: string[]; margin?: number; criteria?: string[] }
const TASKS = ['logic-step-ceilings', 'logic-budget-kit'];
// deadline: reading two JSON files and git; it only turns a hung git into a failure
const LIMIT_MS = 60_000;

it(`${CRITERIA.budget} Budget: deep_kinds' step_ceilings reply and logic.budget over the kit's bakes each have a task naming this criterion with its margin, in budgets valid against the merge base's, so the budget window reads both within their margins of the merge base`, async () => {
  const current = JSON.parse(readFileSync(join(REPO, 'benchmarks/budgets.json'), 'utf8')) as { tasks: Task[] };
  let base: { tasks: Task[] } = { tasks: [] };
  try {
    const commit = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    base = JSON.parse(execFileSync('git', ['show', `${commit}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] })) as { tasks: Task[] };
  } catch (error) {
    blocked(`the merge base's budgets can't be read (git merge-base HEAD origin/main, git show): ${String((error as { stderr?: string }).stderr ?? error).slice(-600)}`);
  }
  const { validateBudgets } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): unknown };
  let refused = '';
  try { validateBudgets(current, base); } catch (error) { refused = error instanceof Error ? error.message : String(error); }
  expect(refused, 'benchmarks/budgets.json is valid against the merge base\'s budgets').toBe('');

  for (const id of TASKS) {
    const task = current.tasks.find((t) => t.id === id);
    expect(task, `benchmarks/budgets.json holds the task ${id}`).toBeDefined();
    expect(task!.criteria ?? [], `the task ${id} names ${CRITERIA.budget} in its criteria, so the budget window's record of it proves the criterion`).toContain(CRITERIA.budget);
    expect(typeof task!.margin === 'number' && Number.isFinite(task!.margin) && task!.margin >= 0, `the task ${id} has its margin against the merge base: ${JSON.stringify(task!.margin)}`).toBe(true);
    const script = task!.command.find((part) => /\.m?[jt]s$/.test(part));
    expect(script !== undefined && existsSync(join(REPO, script)), `the task ${id}'s command names a script of this checkout: ${JSON.stringify(task!.command)}`).toBe(true);
  }
}, LIMIT_MS);
