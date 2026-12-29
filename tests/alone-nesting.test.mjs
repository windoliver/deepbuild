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
const NAMES_IT = "const source = 'tests/acceptance/393/writer.test.ts';\n";

test('the alone lint names a file outside the alone list that runs an alone-listed file in a child vitest, and its fix', (t) => {
  const run = lintIn(t, { 'tests/acceptance/990001/nests.test.ts': RUNS_IT });
  assert.match(run.stdout, /^FAIL alone: tests\/acceptance\/990001\/nests\.test\.ts runs tests\/acceptance\/393\/writer\.test\.ts, which is alone \(shared: the GPU\), in a child vitest beside the parallel block\n {2}Fix: .*shared: the GPU/m, run.stdout + run.stderr);
  assert.equal(run.status, 1);
});

test('the alone lint names no file that only names an alone-listed file without running vitest', (t) => {
  const run = lintIn(t, { 'tests/acceptance/990002/names.test.ts': NAMES_IT });
  assert.doesNotMatch(run.stdout, /990002/, run.stdout + run.stderr);
});
