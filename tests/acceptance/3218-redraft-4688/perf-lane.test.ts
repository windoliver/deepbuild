import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const ID = '#3218.776b3d1a';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));

interface Task { id: string; command: string[]; initialReason?: string; changeReason?: string }
interface Budgets { tasks: Task[] }
interface Benchmark {
  validateBudgets(current: Budgets, base: Budgets, approved: unknown): unknown;
  approvedItems(root: string, base: string, head: string): unknown;
}

const cleanEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && key !== 'NODE_OPTIONS'));

function mergeBase(): string {
  const run = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], {
    cwd: REPO,
    encoding: 'utf8',
    // deadline: one local git read
    timeout: 30_000,
  });
  const sha = (run.stdout ?? '').trim();
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) throw Error(`${ID} BLOCKED: no merge base to compare with (git merge-base HEAD origin/main in ${REPO}): ${(run.stderr ?? '').trim()}`);
  console.log(`${ID} the merge base: ${sha} (git merge-base HEAD origin/main)`);
  return sha;
}

describe(`${ID} Budgets compared with the merge base: the perf lane times the ask for four resources with 1,000 leases held against the merge base`, () => {
  it(`${ID} benchmarks holds a task whose reason names issue 3218 and times asks for four resources with 1,000 leases held, it runs to exit 0, and the budgets are valid against the merge base's`, async () => {
    const base = mergeBase();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as Budgets;
    const established = JSON.parse(budgetsTextAt(REPO, base)) as Budgets;
    const task = current.tasks.find((t) => /#3218\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    expect(task?.id ?? null, `${ID} benchmarks/tasks must hold a task whose reason names #3218, timing asks for four resources with 1,000 leases held, so the perf lane compares it with the merge base ${base}`).not.toBeNull();
    const { validateBudgets, approvedItems } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as Benchmark;
    expect(() => validateBudgets(current, established, approvedItems(REPO, base, 'HEAD')), `${ID} benchmarks/budgets.json and its tasks must be valid against the merge base's (${base})`).not.toThrow();
    const [command, ...args] = task!.command;
    const ran = spawnSync(command!, args, {
      cwd: REPO,
      env: cleanEnv(),
      encoding: 'utf8',
      maxBuffer: 64 << 20,
      // deadline: one run of the perf lane's task, which holds 1,000 leases and makes 1,000 asks
      timeout: 300_000,
    });
    expect(ran.status, `${ID} the task ${task!.id} (${task!.command.join(' ')}) runs to exit 0: ${(ran.stderr ?? '').slice(-2000)}`).toBe(0);
  },
  // deadline: a git read, the budgets read at the merge base, and one run of the task
  600_000);
});
