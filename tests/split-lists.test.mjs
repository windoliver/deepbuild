import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ratchetCheckout } from './ratchet-checkout.mjs';
import { write } from './scratch.mjs';

const LISTED = 'crates/fixture/tests/waits.rs';
const SLEEPS = 'use std::thread::sleep;\nuse std::time::Duration;\n#[test]\nfn waits() {\n    sleep(Duration::from_millis(1));\n}\n';

const lists = (central, own) => ({ 'scripts/wait-ceilings.json': `${JSON.stringify(central)}\n`, 'crates/fixture/wait-ceilings.json': `${JSON.stringify(own)}\n` });
const repo = (t, central, own) => ratchetCheckout(t, 'split-lists-', { [LISTED]: SLEEPS, ...lists(central, own) });
const ratchet = (cwd) => spawnSync(process.execPath, ['scripts/wait-ratchet.mjs'], { cwd, encoding: 'utf8' });

test('the wait ratchet reads a package\'s own list with the central one, and passes a file at its ceiling there', (t) => {
  const result = ratchet(repo(t, {}, { [LISTED]: 1 }));
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /^PASS waits: 1 test files, 1 of them listed/m);
});

test('a file listed in both the central list and its package\'s own is INVALID, naming both lists', (t) => {
  const result = ratchet(repo(t, { [LISTED]: 1 }, { [LISTED]: 1 }));
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^INVALID waits: .*crates\/fixture\/tests\/waits\.rs is listed in both scripts\/wait-ceilings\.json and crates\/fixture\/wait-ceilings\.json/m);
});

test('lists at the merge base that can\'t be read as one are BLOCKED, not read as no merge base', (t) => {
  const cwd = repo(t, { [LISTED]: 1 }, { [LISTED]: 1 });
  write(cwd, lists({}, { [LISTED]: 2 }));
  const result = ratchet(cwd);
  assert.equal(result.status, 2, result.stdout);
  assert.match(result.stdout, /^BLOCKED waits: the merge base's lists can't be read as one/m);
});

test('a ceiling raised while moving out of a package\'s list fails against the merge base\'s', (t) => {
  const cwd = repo(t, {}, { [LISTED]: 1 });
  write(cwd, { 'scripts/wait-ceilings.json': `${JSON.stringify({ [LISTED]: 2 })}\n`, [LISTED]: `${SLEEPS}#[test]\nfn again() {\n    sleep(Duration::from_millis(1));\n}\n` });
  rmSync(join(cwd, 'crates/fixture/wait-ceilings.json'));
  const result = ratchet(cwd);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^FAIL waits: crates\/fixture\/tests\/waits\.rs: 2 fixed waits .*over its ceiling of 1, the merge base's/m);
});
