import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC } from '../criteria.ts';
import { NODE, REPO } from './run.ts';

const SEARCHING_TASKS = ['reading-find', 'commandk-lookup'];
interface Task { id: string; command: string[]; initialReason?: string; criteria?: string[] }
interface Budgets { tasks: Task[] }
const current = (): Budgets => JSON.parse(readFileSync(join(REPO, 'benchmarks/budgets.json'), 'utf8')) as Budgets;
function mergeBase(): Budgets {
  const sha = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
  return JSON.parse(execFileSync('git', ['show', `${sha}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })) as Budgets;
}
function newTasks(): Task[] {
  const before = new Set(mergeBase().tasks.map((t) => t.id));
  return current().tasks.filter((t) => !before.has(t.id) && (/#3476\b/.test(String(t.initialReason)) || (t.criteria ?? []).some((c) => c.startsWith('#3476.'))) && t.command.some((part) => part.startsWith('benchmarks/')));
}

const ran = new Map<string, { status: number | null; stdout: string; stderr: string }>();
function run(task: Task): { status: number | null; stdout: string; stderr: string } {
  if (!ran.has(task.id)) {
    const [cmd, ...args] = task.command;
    const r = spawnSync(cmd === 'node' ? NODE : cmd!, args, { cwd: REPO, encoding: 'utf8', timeout: 3_600_000, maxBuffer: 256 << 20 });
    ran.set(task.id, { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' });
  }
  return ran.get(task.id)!;
}
function reportOf(stdout: string): unknown {
  for (const line of stdout.trim().split('\n').reverse()) {
    try {
      const value: unknown = JSON.parse(line);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {
      continue;
    }
  }
  return undefined;
}
interface Leaf { path: string; key: string; value: number }
function numbersIn(value: unknown, path: string[] = []): Leaf[] {
  if (typeof value === 'number') return [{ path: path.join('.'), key: path[path.length - 1] ?? '', value }];
  if (Array.isArray(value)) return value.flatMap((item, n) => numbersIn(item, [...path, String(n)]));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => numbersIn(item, [...path, key]));
  return [];
}
const counted = (leaf: Leaf): boolean => Number.isSafeInteger(leaf.value) && leaf.value > 0 && /byte/i.test(leaf.path);

describe(`${AC(9)} budgets, compared with the merge base in the local preflight`, () => {
  it(`${AC(9)} budgets.json is valid against the merge base's, keeps the reading tasks that search, and gains a perf task for #3476`, async () => {
    const { validateBudgets } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { validateBudgets(now: unknown, then: unknown): void };
    validateBudgets(current(), mergeBase());
    expect(SEARCHING_TASKS.filter((id) => !current().tasks.some((t) => t.id === id)), 'the reading tasks that search are still there').toEqual([]);
    expect(newTasks().map((t) => t.id), 'a new perf task, naming #3476, holds the second criterion\'s refresh').not.toEqual([]);
  });

  it(`${AC(9)} the new task and the reading tasks that search each run and exit 0`, () => {
    const tasks = [...newTasks(), ...current().tasks.filter((t) => SEARCHING_TASKS.includes(t.id))];
    expect(tasks.length, 'the tasks to run').toBeGreaterThan(SEARCHING_TASKS.length);
    for (const task of tasks) {
      const r = run(task);
      expect(r.status, `${task.id} (${task.command.join(' ')}): ${r.stderr.slice(-2000)}`).toBe(0);
    }
  }, 14_400_000);
});

describe(`${AC(8)} the perf task's record holds the index's bytes and the indexed text's bytes`, () => {
  it(`${AC(8)} the new task's report, its last line of JSON, names both as counts of bytes`, () => {
    const tasks = newTasks();
    expect(tasks.map((t) => t.id), 'BLOCKED: no new perf task names #3476').not.toEqual([]);
    for (const task of tasks) {
      const r = run(task);
      expect(r.status, `${task.id} exits 0: ${r.stderr.slice(-2000)}`).toBe(0);
      const report = reportOf(r.stdout);
      expect(report, `${task.id} prints a report: its last line that is a JSON object`).toBeDefined();
      const leaves = numbersIn(report).filter(counted);
      const text = leaves.filter((leaf) => /text/i.test(leaf.path));
      const index = leaves.filter((leaf) => /index/i.test(leaf.path) && !/text/i.test(leaf.key));
      const shown = JSON.stringify(report).slice(0, 1500);
      expect(text.map((leaf) => leaf.path), `${task.id}'s report holds the indexed text's bytes, a whole number of bytes under a name that says text: ${shown}`).not.toEqual([]);
      expect(index.map((leaf) => leaf.path), `${task.id}'s report holds the index's bytes, a whole number of bytes under a name that says index and not text: ${shown}`).not.toEqual([]);
    }
  }, 14_400_000);
});
