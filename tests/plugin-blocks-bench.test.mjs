// #3865: every budget task benchmarks/plugin-blocks.mjs runs reaches its measurement. The perf lane runs them only at
// release, so a package the bench installs that the extension host refuses (as #66's listed stream source was for the
// other five tasks) stopped four budgets measuring anything, unseen until then. The tasks come from budgets.json, as
// the perf lane reads them, so a task added there is covered here too.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const tasks = JSON.parse(readFileSync(new URL('../benchmarks/budgets.json', import.meta.url), 'utf8')).tasks
  .filter((task) => task.command[0] === 'node' && task.command[1] === 'benchmarks/plugin-blocks.mjs');

test('budgets.json holds plug-in block tasks', () => assert.ok(tasks.length >= 4, `${tasks.length} tasks run benchmarks/plugin-blocks.mjs`));

for (const task of tasks) {
  test(`${task.id} measures`, () => {
    const run = spawnSync(process.execPath, task.command.slice(1), { cwd: REPO, encoding: 'utf8', timeout: 120_000 });
    assert.equal(run.status, 0, `${task.command.join(' ')} exits 0:\n${run.stderr.slice(-2000)}`);
    const reading = JSON.parse(run.stdout.trim().split('\n').at(-1));
    assert.ok(Number.isFinite(reading.ms) && reading.ms > 0, `it prints the ms it measured: ${run.stdout.slice(-500)}`);
  });
}
