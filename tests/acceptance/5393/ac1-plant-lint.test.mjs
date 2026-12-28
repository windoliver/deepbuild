import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ID = '#5393.4af942cd';

test(`${ID} node scripts/plant-lint.mjs prints PASS plant on this checkout`, () => {
  const run = spawnSync(process.execPath, ['scripts/plant-lint.mjs'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error) assert.fail(`BLOCKED: node scripts/plant-lint.mjs did not run: ${run.error.message}`);
  const lines = `${run.stdout ?? ''}`.split('\n').filter(Boolean);
  assert.deepEqual(
    { exit: run.status, findings: lines.filter((line) => line.startsWith('FAIL plant')), passLine: lines.includes('PASS plant') },
    { exit: 0, findings: [], passLine: true },
    `FAIL: node scripts/plant-lint.mjs exited ${run.status} printing:\n${lines.join('\n')}${run.stderr ? `\n${run.stderr}` : ''}`,
  );
});
