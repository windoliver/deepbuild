import { describe, expect, it } from 'vitest';
import { compare, type Budget } from '../../../scripts/benchmark.mjs';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

function preflightTask(id: string): Budget & { command: string[] } {
  const manifest = JSON.parse(budgetsText(new URL('../../../benchmarks/budgets.json', import.meta.url))) as { tasks: (Budget & { command: string[] })[] };
  const task = manifest.tasks.find((entry) => entry.id === id);
  if (!task) throw new Error(`the preflight's budget manifest has no task ${id}`);
  return task;
}

const reading = (p50Ms: number) => ({ p50Ms, p95Ms: p50Ms * 2, peakBytes: 80_000_000 });

describe('#28.2ab958de the 1,000-run verdict compared with the merge base', () => {
  it('#28.2ab958de the preflight times the 1,000-run verdict and fails a p50 more than 50% over the merge base while passing one within it', () => {
    const task = preflightTask('verdict-1000-runs');
    expect(task.command).toEqual(['node', 'benchmarks/verdicts.mjs', 'verdict-1000-runs']);
    expect(() => compare(task, reading(160), reading(100), ['p50Ms'])).toThrow(/verdict-1000-runs: p50Ms 160 regressed beyond base 100/);
    expect(compare(task, reading(140), reading(100), ['p50Ms'])).toEqual({ status: 'PASS' });
  });
});
