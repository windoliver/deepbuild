import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const IDS = ['canvas-math', 'canvas-ground'];
const tasks = JSON.parse(budgetsText(new URL('../benchmarks/budgets.json', import.meta.url))).tasks.filter((task) => IDS.includes(task.id));
const metal = process.platform === 'darwin' ? false : `the tasks draw on macOS's Metal device; this is ${process.platform}`;

test('budgets.json holds the tasks', () => assert.deepEqual(tasks.map((t) => t.id).sort(), [...IDS].sort()));

for (const task of tasks) {
  test(`${task.id} measures`, { skip: metal, timeout: 60 * 60_000 }, () => {
    const run = spawnSync(process.execPath, task.command.slice(1), { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30 });
    assert.equal(run.status, 0, `${task.command.join(' ')} exits 0:\n${run.stderr.slice(-2000)}`);
    const report = JSON.parse(run.stdout.trim().split('\n').at(-1));
    assert.equal(report.task, task.id, `it reports its task: ${run.stdout.slice(-500)}`);
    assert.equal(report.runs?.length, 5, `it reports five runs: ${run.stdout.slice(-500)}`);
    for (const [k, r] of report.runs.entries()) {
      for (const target of Object.keys(task.targets)) assert.ok(Number.isFinite(r[target]), `run ${k + 1} measures ${target}: ${JSON.stringify(r).slice(0, 500)}`);
    }
  });
}
