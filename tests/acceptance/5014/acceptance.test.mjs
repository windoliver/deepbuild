import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));

test('the Agents page and the Terminal tab redraw on hub pushes with 0 reads, and planted 250 ms polls fail the counters', () => {
  const run = spawnSync('cargo', ['test', '--locked', '-p', 'deep-app', '--features', 'env-plants', '--test', 'acceptance_5014', '--no-fail-fast'], { cwd: REPO, encoding: 'utf8', timeout: 7_200_000, maxBuffer: 256 * 1024 * 1024 });
  const said = `${run.stdout}\n${run.stderr}`;
  assert.equal(run.status, 0, said.slice(-20_000));
  assert.match(said, /test result: ok\. 6 passed/, 'all six tests ran and passed');
});
