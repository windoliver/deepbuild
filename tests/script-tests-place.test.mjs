import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const CHECKOUT = fileURLToPath(new URL('../', import.meta.url));

test('every test of a script lies in tests/, where the unit lane finds it, and none beside its script', () => {
  const beside = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'scripts/*.test.mjs'], { cwd: CHECKOUT, encoding: 'utf8' });
  assert.deepEqual(beside.split('\n').filter(Boolean), []);
});
