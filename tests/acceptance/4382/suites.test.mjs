import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BASE, git, root } from './helpers.mjs';

const SUITES = ['1002', '1003', '1100', '1172', '1453', '1454', '1477', '1482', '1550', '1551'];
const atBase = new Set(git('ls-tree', '--name-only', `${BASE}:tests/acceptance`).split('\n').filter(Boolean));
const present = SUITES.filter((n) => atBase.has(n));

test('#4382 AC6 the named app and replica suites are unchanged from the base', (t) => {
  t.diagnostic(`suites the base holds: ${present.join(' ')}; none at the base for ${SUITES.filter((n) => !atBase.has(n)).join(' ')}`);
  const changed = git('diff', '--name-only', BASE, '--', ...present.map((n) => `tests/acceptance/${n}`)).split('\n').filter(Boolean);
  assert.deepEqual(changed, []);
});

function runSuite(n) {
  const folder = join(root, 'tests', 'acceptance', n);
  const files = readdirSync(folder);
  if (files.some((file) => file.endsWith('.test.ts'))) {
    return spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', folder, '--no-file-parallelism', '--testTimeout=600000'], { cwd: root, encoding: 'utf8', timeout: 10_800_000, maxBuffer: 1024 ** 3 });
  }
  return spawnSync(process.execPath, ['--test', ...files.filter((file) => file.endsWith('.test.mjs')).map((file) => join(folder, file))], { cwd: root, encoding: 'utf8', timeout: 10_800_000, maxBuffer: 1024 ** 3 });
}

for (const n of present) {
  test(`#4382 AC6 the #${n} acceptance suite passes unchanged on the new shell`, () => {
    assert.ok(existsSync(join(root, 'tests', 'acceptance', n)), `tests/acceptance/${n} is gone`);
    const ran = runSuite(n);
    assert.equal(ran.status, 0, `tests/acceptance/${n} exited ${ran.status ?? ran.signal}: ${(ran.stdout ?? '').slice(-1500)}${(ran.stderr ?? '').slice(-600)}`);
  });
}
