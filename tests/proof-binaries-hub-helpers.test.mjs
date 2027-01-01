import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import test from 'node:test';
import { selectBinaries } from '../scripts/proof-binaries.mjs';
import { crateFiles, scratch } from './scratch.mjs';

const HUB = "import { spawnSync } from 'node:child_process';\nimport test from 'node:test';\n";

const workspace = (t, tests) => realpathSync(scratch(t, 'deep-1520-helpers-', { ...crateFiles('deep-hook', 'deep-show', 'deep-js-list', 'deep-evidence'), ...tests }));

test('a test that starts the hub gets deep-evidence, which its hub hashes a run\'s output through (#1520)', (t) => {
  const dir = workspace(t, { 'tests/acceptance/1/hub.test.mjs': `${HUB}test('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run']));\n` });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/1/hub.test.mjs']).target.sort(), ['deep-evidence', 'deep-hook', 'deep-show']);
});

test('a hub test whose check runs node --test gets deep-js-list, which the hub lists that command\'s tests through (#1520)', (t) => {
  const dir = workspace(t, {
    'tests/acceptance/1/spec.mjs': "export const SPEC = 'checks:\\n  unit: { type: command, run: \"node --test tests/unit.test.js\" }\\n';\n",
    'tests/acceptance/1/hub.test.mjs': `${HUB}import { SPEC } from './spec.mjs';\ntest('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run', SPEC]));\n`,
  });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/1/hub.test.mjs']).target.sort(), ['deep-evidence', 'deep-hook', 'deep-js-list', 'deep-show']);
});

test('a hub test whose check command a template writes as node and a chosen --test gets deep-js-list too (#29)', (t) => {
  const dir = workspace(t, {
    'tests/acceptance/1/spec.mjs': "export const command = (path, listed) => `node ${listed ? '--test ' : ''}${path}`;\n",
    'tests/acceptance/1/hub.test.mjs': `${HUB}import { command } from './spec.mjs';\ntest('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run', command('tests/unit.test.js', true)]));\n`,
  });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/1/hub.test.mjs']).target.sort(), ['deep-evidence', 'deep-hook', 'deep-js-list', 'deep-show']);
});

test('a test that runs a benchmark which starts the hub gets the hub\'s binaries, as the benchmark\'s hub needs them (#18)', (t) => {
  const dir = workspace(t, {
    'benchmarks/bench.mjs': "import { spawn } from 'node:child_process';\nimport { join } from 'node:path';\nspawn(process.execPath, [join(process.cwd(), 'packages/cli/dist/main.js'), 'hub', 'run']);\n",
    'tests/acceptance/1/bench.test.mjs': `${HUB}const BENCH = 'benchmarks/bench.mjs';\ntest('bench', () => spawnSync('node', [BENCH, 'backfill']));\n`,
  });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/1/bench.test.mjs']).target.sort(), ['deep-evidence', 'deep-hook', 'deep-show']);
});
