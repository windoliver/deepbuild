import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { knownFailures } from '../../../scripts/lanes.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const preflightName = 'the unit lane runs each reference-Mac budget file alone, after the parallel block';
const preflightId = `tests/preflight.test.mjs › ${preflightName}`;
const escapeForPattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function environmentOutsideTheRunner() {
  const { NODE_TEST_CONTEXT, ...rest } = process.env;
  return rest;
}

function runPreflightTest() {
  return spawnSync(process.execPath, ['--test', '--test-reporter=tap', `--test-name-pattern=^${escapeForPattern(preflightName)}$`, 'tests/preflight.test.mjs'], {
    cwd: root,
    env: environmentOutsideTheRunner(),
    encoding: 'utf8',
    timeout: 120_000,
  });
}

const knownIds = (known) => Object.values(known).flatMap((section) => (Array.isArray(section)
  ? section.map((entry) => (typeof entry === 'string' ? entry : entry?.id))
  : section && typeof section === 'object' ? Object.keys(section) : []));

test('#1624.c5989a44 tests/preflight.test.mjs › the unit lane runs each reference-Mac budget file alone, after the parallel block passes when run by name', () => {
  const run = runPreflightTest();
  const report = `${run.stdout}\n${run.stderr}`;
  assert.equal(run.error, undefined, report);
  assert.match(run.stdout, /^# tests 1$/m, report);
  assert.match(run.stdout, new RegExp(`^ok 1 - ${escapeForPattern(preflightName)}$`, 'm'), report);
  assert.match(run.stdout, /^# pass 1$/m, report);
  assert.match(run.stdout, /^# fail 0$/m, report);
  assert.equal(run.status, 0, report);
});

test('#1624.c5989a44 the known failures list no entry for tests/preflight.test.mjs › the unit lane runs each reference-Mac budget file alone, after the parallel block', () => {
  const ids = knownIds(knownFailures(root));
  assert.ok(ids.length > 0);
  assert.deepEqual(ids.filter((id) => id === preflightId || id?.startsWith(`${preflightId} `)), []);
});
