import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../../../', import.meta.url));

const runLint = (script) => {
  const run = spawnSync(process.execPath, [`scripts/${script}`], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 28 });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
};

const findingsUnder = (output, kind, folder) => output.split('\n').filter((line) => line.startsWith(`FAIL ${kind}: ${folder}`));

test('#4821.919adf80 loads-lint prints no finding under tests/acceptance/4395-redraft-ac1/', () => {
  const { status, output } = runLint('loads-lint.mjs');
  assert.ok(/^(?:PASS|FAIL) loads\b/m.test(output), `loads-lint judged nothing (exit ${status}):\n${output}`);
  assert.deepEqual(findingsUnder(output, 'loads', 'tests/acceptance/4395-redraft-ac1/'), []);
});

test('#4821.2e0c38ab alone-lint prints no finding under tests/acceptance/4395-redraft2-planted/', () => {
  const { status, output } = runLint('alone-lint.mjs');
  assert.ok(/^(?:PASS|FAIL) alone\b/m.test(output) && !/^BLOCKED alone\b/m.test(output), `alone-lint judged nothing (exit ${status}):\n${output}`);
  assert.deepEqual(findingsUnder(output, 'alone', 'tests/acceptance/4395-redraft2-planted/'), []);
});
