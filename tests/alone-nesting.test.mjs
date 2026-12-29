import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { alone, aloneReasons, listed } from '../scripts/lanes.mjs';
import { scratch, write } from './scratch.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

const NESTING = [
  ['tests/acceptance/2084/closure/closure.test.ts', 'tests/acceptance/1015/claude.test.ts'],
  ['tests/acceptance/3014/ac1-unbound.test.ts', 'tests/acceptance/393/writer.test.ts'],
  ['tests/acceptance/2312/apple-python.test.ts', 'tests/acceptance/351/guide.test.ts'],
  ['tests/acceptance/2669-redraft-a691df86/redraft-319-passes.test.ts', 'tests/acceptance/83/redraft-319/status.test.ts'],
  ['tests/acceptance/2790/drift.test.ts', 'tests/acceptance/351/guide.test.ts'],
  ['tests/acceptance/2793/slot-row.test.ts', 'tests/acceptance/349/slot-table.test.ts'],
  ['tests/acceptance/3398/one-person.test.ts', 'tests/acceptance/62-redraft-1894/scope.test.ts'],
  ['tests/acceptance/3300/judge-only.test.ts', 'tests/acceptance/854/patch.test.ts'],
  ['tests/acceptance/3784/spine.test.ts', 'tests/acceptance/567/fast.test.ts'],
  ['tests/acceptance/1337/visible.test.ts', 'tests/acceptance/669/fast.test.ts'],
  ['tests/acceptance/3519/drift.test.ts', 'tests/acceptance/508/ac1-skill.test.ts'],
  ['tests/acceptance/1662/ac3-planted.test.ts', 'tests/acceptance/124/ac7-ui-check.test.ts'],
  ['tests/acceptance/2745/guide.test.mjs', 'tests/acceptance/351/guide.test.ts'],
  ['tests/acceptance/2658/ac5.test.mjs', 'tests/acceptance/393/writer.test.ts'],
  ['tests/acceptance/689-redraft-2047/ac4-app-in-unit-lane.test.mjs', 'tests/acceptance/16/address.test.ts'],
];

const reasonOf = (file) => aloneReasons[alone.find((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry))];

test('a file that runs an alone-listed file in a child vitest is alone too, for the reason the file it runs is', () => {
  for (const [file, nested] of NESTING) {
    assert.ok(listed(alone, file), `${file} runs ${nested} in a child vitest, so it is in the alone list`);
    assert.equal(reasonOf(file), reasonOf(nested), `${file} is alone for ${nested}'s reason`);
  }
});

function lintIn(t, files) {
  const dir = scratch(t, 'deep-alone-nesting-');
  cpSync(join(root, 'scripts'), join(dir, 'scripts'), { recursive: true });
  write(dir, files);
  return spawnSync(process.execPath, [join(dir, 'scripts/alone-lint.mjs')], { cwd: dir, encoding: 'utf8' });
}

const RUNS_IT = "spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/acceptance/393/writer.test.ts']);\n";
const RUNS_IT_BY_ROOT = "const SUITE = { root: 'tests/acceptance/393', files: ['writer.test.ts'] };\nspawnSync('node_modules/.bin/vitest', ['run', '--root', SUITE.root, ...SUITE.files]);\n";
const RUNS_TWO = "spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/acceptance/1015/claude.test.ts', 'tests/acceptance/393/writer.test.ts']);\n";
const NAMES_IT = "const source = 'tests/acceptance/393/writer.test.ts';\n";
const findingsOf = (stdout) => stdout.split('\n').filter((line) => line.startsWith('FAIL alone: '));

test('the alone lint names a file outside the alone list that runs an alone-listed file in a child vitest, and its fix', (t) => {
  const run = lintIn(t, { 'tests/acceptance/990001/nests.test.ts': RUNS_IT });
  assert.match(run.stdout, /^FAIL alone: tests\/acceptance\/990001\/nests\.test\.ts runs tests\/acceptance\/393\/writer\.test\.ts, which is alone \(shared: the GPU\), in a child vitest beside the parallel block\n {2}Fix: .*shared: the GPU/m, run.stdout + run.stderr);
  assert.equal(run.status, 1);
});

test('the alone lint names a file that runs an alone file by its suite root and file name through .bin/vitest', (t) => {
  const run = lintIn(t, { 'tests/acceptance/990003/roots.test.ts': RUNS_IT_BY_ROOT, 'tests/acceptance/393/writer.test.ts': '' });
  assert.match(run.stdout, /^FAIL alone: tests\/acceptance\/990003\/roots\.test\.ts runs tests\/acceptance\/393\/writer\.test\.ts, which is alone \(shared: the GPU\)/m, run.stdout + run.stderr);
});

test('the alone lint names a file that runs alone files of two reasons once, with the stronger reason', (t) => {
  const run = lintIn(t, { 'tests/acceptance/990004/two.test.ts': RUNS_TWO });
  const mine = findingsOf(run.stdout).filter((line) => line.includes('990004'));
  assert.equal(mine.length, 1, run.stdout + run.stderr);
  assert.match(mine[0], /which is alone \(shared: the GPU\)/);
});

test('the alone lint names no file that only names an alone-listed file without running vitest', (t) => {
  const run = lintIn(t, { 'tests/acceptance/990002/names.test.ts': NAMES_IT });
  assert.match(run.stdout, /^BLOCKED alone/m, run.stdout + run.stderr);
  assert.deepEqual(findingsOf(run.stdout), [], run.stdout + run.stderr);
});
