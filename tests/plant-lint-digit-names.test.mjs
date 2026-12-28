import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scratch } from './scratch.mjs';

const LINT = fileURLToPath(new URL('../scripts/plant-lint.mjs', import.meta.url));

const lintHubSource = (t, source) => {
  const root = scratch(t, 'deep-plant-lint-', { [join('packages', 'hub', 'src', 'jobs.ts')]: source });
  mkdirSync(join(root, 'crates', 'deep-app', 'src'), { recursive: true });
  return spawnSync(process.execPath, [LINT, '--root', root], { encoding: 'utf8' });
};

test('plant-lint fails a digit-named plant variable that a TypeScript package names outside a process.env read', (t) => {
  const run = lintHubSource(t, "const plant = process.env['DEEP_454_PLANT'];\n");
  assert.deepEqual({ status: run.status, failed: /^FAIL plant: packages\/hub\/src\/jobs\.ts:1: /m.test(run.stdout) }, { status: 1, failed: true }, run.stdout);
});

test('plant-lint passes a digit-named plant variable read as process.env.<name>, which release-stage blanks', (t) => {
  const run = lintHubSource(t, 'const plant = process.env.DEEP_454_PLANT;\n');
  assert.deepEqual({ status: run.status, stdout: run.stdout.trim() }, { status: 0, stdout: 'PASS plant' });
});
