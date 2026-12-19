import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readRun } from '../scripts/lanes.mjs';

const checkout = fileURLToPath(new URL('../', import.meta.url));
const retiredId = 'tests/old.test.ts › retired by its redraft';
const skippedId = 'tests/old.test.ts › skipped without a redraft';
const otherId = 'tests/old.test.ts › still judged';
const redraft = 'tests/old-redraft/old.test.ts';
const retired = { id: retiredId, note: '', reason: 'retired by #9001: tests/old-redraft/old.test.ts is its test', approval: '#9001', redraft };
const skipped = { id: skippedId, note: '', reason: 'gated on the opt-in variable DEEP_FIXTURE', approval: '#9002' };
const ownerRetiredId = 'tests/old.test.ts › retired by the owner with no redraft';
const ownerRetired = { id: ownerRetiredId, note: '', reason: 'retired by #9003 on the owner\'s decision: no test replaces it', approval: '#9003', retired: true };

function tree(t, files) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'deep-retired-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  }
  return cwd;
}
const knownFailures = (skips) => JSON.stringify({ failures: {}, lint: {}, timing: [], skips });
const stateOf = (run, id) => run.tests.find((row) => row.id === id)?.state;

test('a retired test that still runs reads LISTED whether it fails or passes, and its failure explains the run', (t) => {
  const cwd = tree(t, { 'scripts/known-failures.json': knownFailures([retired, skipped]) });
  const failed = readRun({ failures: [{ id: retiredId, state: 'FAIL', message: 'timed out in 5000ms' }], passed: [otherId] }, 1, cwd, []);
  assert.equal(stateOf(failed, retiredId), 'LISTED');
  assert.equal(failed.explained, true);
  const passed = readRun({ failures: [], passed: [retiredId, otherId] }, 0, cwd, []);
  assert.equal(stateOf(passed, retiredId), 'LISTED');
  assert.equal(stateOf(passed, otherId), 'PASS');
});

test('a run of a test whose skips entry names no redraft, or of a test no entry names, stays FAIL', (t) => {
  const cwd = tree(t, { 'scripts/known-failures.json': knownFailures([retired, skipped]) });
  const run = readRun({ failures: [{ id: skippedId, state: 'FAIL', message: 'ran' }, { id: otherId, state: 'FAIL', message: 'new failure' }], passed: [] }, 1, cwd, []);
  assert.equal(stateOf(run, skippedId), 'FAIL');
  assert.equal(stateOf(run, otherId), 'FAIL');
  assert.equal(run.explained, false);
});

test('a test its skips entry marks retired with no redraft reads LISTED whether it fails or passes, and its failure explains the run', (t) => {
  const cwd = tree(t, { 'scripts/known-failures.json': knownFailures([ownerRetired, skipped]) });
  const failed = readRun({ failures: [{ id: ownerRetiredId, state: 'FAIL', message: 'expected 1 to be 0' }], passed: [otherId] }, 1, cwd, []);
  assert.equal(stateOf(failed, ownerRetiredId), 'LISTED');
  assert.equal(failed.explained, true);
  const passed = readRun({ failures: [], passed: [ownerRetiredId, otherId] }, 0, cwd, []);
  assert.equal(stateOf(passed, ownerRetiredId), 'LISTED');
  assert.equal(stateOf(passed, otherId), 'PASS');
});

function check(t, files) {
  const cwd = tree(t, files);
  mkdirSync(join(cwd, 'scripts'), { recursive: true });
  for (const script of ['known-failures-check.mjs', 'known-lists.mjs']) copyFileSync(join(checkout, 'scripts', script), join(cwd, 'scripts', script));
  return spawnSync(process.execPath, ['scripts/known-failures-check.mjs'], { cwd, encoding: 'utf8' });
}

test('the known-failures check fails a retired entry whose redraft file the tree does not hold, naming it', (t) => {
  const source = "import { test } from 'vitest';\ntest('retired by its redraft', () => {});\n";
  const missing = check(t, { 'scripts/known-failures.json': knownFailures([retired]), 'tests/old.test.ts': source });
  assert.equal(missing.status, 1, missing.stdout + missing.stderr);
  assert.match(missing.stdout, new RegExp(`^FAIL known-failures\\.json: skips ${retiredId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: its redraft ${redraft} is not in the tree`, 'm'));
  const held = check(t, { 'scripts/known-failures.json': knownFailures([retired]), 'tests/old.test.ts': source, [redraft]: source });
  assert.equal(held.status, 0, held.stdout + held.stderr);
});

test('the known-failures check fails a skips entry whose retired is anything but true, naming it', (t) => {
  const source = "import { test } from 'vitest';\ntest('retired by the owner with no redraft', () => {});\n";
  const loose = check(t, { 'scripts/known-failures.json': knownFailures([{ ...ownerRetired, retired: 'yes' }]), 'tests/old.test.ts': source });
  assert.equal(loose.status, 1, loose.stdout + loose.stderr);
  assert.match(loose.stdout, new RegExp(`^FAIL known-failures\\.json: skips ${ownerRetiredId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: its retired is "yes", not true`, 'm'));
  const held = check(t, { 'scripts/known-failures.json': knownFailures([ownerRetired]), 'tests/old.test.ts': source });
  assert.equal(held.status, 0, held.stdout + held.stderr);
});

test('the known-failures check places a retired test whose title its file builds from a constant in a module it imports', (t) => {
  const taggedId = 'tests/old.test.ts › AC1 #9004.0a1b2c3d a criterion its helper spells out';
  const entry = { ...retired, id: taggedId };
  const helper = "export const CRITERION = { 1: 'a criterion its helper spells out' };\nexport const named = (n) => `AC${n} #9004.0a1b2c3d ${CRITERION[n]}`;\n";
  const source = "import { test } from 'vitest';\nimport { named } from './helpers.ts';\ntest(named(1), () => {});\n";
  const placed = check(t, { 'scripts/known-failures.json': knownFailures([entry]), 'tests/old.test.ts': source, 'tests/helpers.ts': helper, [redraft]: source });
  assert.equal(placed.status, 0, placed.stdout + placed.stderr);
  const unimported = check(t, { 'scripts/known-failures.json': knownFailures([entry]), 'tests/old.test.ts': source.replace("'./helpers.ts'", "'./other.ts'"), 'tests/other.ts': 'export const named = String;\n', 'tests/helpers.ts': helper, [redraft]: source });
  assert.equal(unimported.status, 1, unimported.stdout + unimported.stderr);
  assert.match(unimported.stdout, /names a test the tree doesn't hold/);
});
