import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const tasks = JSON.parse(budgetsText(fileURLToPath(new URL('../benchmarks/budgets.json', import.meta.url)))).tasks
  .filter((task) => task.command[0] === 'node' && task.command[1] === 'benchmarks/plugin-blocks.mjs');

test('budgets.json holds plug-in block tasks', () => assert.ok(tasks.length > 0, `${tasks.length} tasks run benchmarks/plugin-blocks.mjs`));

for (const task of tasks) {
  test(`${task.id} measures`, () => {
    const run = spawnSync(process.execPath, task.command.slice(1), { cwd: REPO, encoding: 'utf8', timeout: 120_000 });
    assert.equal(run.status, 0, `${task.command.join(' ')} exits 0:\n${run.stderr.slice(-2000)}`);
    const reading = JSON.parse(run.stdout.trim().split('\n').at(-1));
    assert.ok(Number.isFinite(reading.ms) && reading.ms > 0, `it prints the ms it measured: ${run.stdout.slice(-500)}`);
  });
}
