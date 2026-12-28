import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { BASE, judgeLock, LOCK_LIMIT, plantedLockText, root, withPlantedFile } from './helpers.mjs';

test('#4980 AC1 the root Cargo.lock holds fewer than 690 packages by grep -c \'^name = \' Cargo.lock', () => {
  const { count, passes } = judgeLock(join(root, 'Cargo.lock'));
  assert.ok(passes, `the root Cargo.lock holds ${count} packages, not fewer than ${LOCK_LIMIT}`);
});

test('#4980 AC1 planted: a Cargo.lock with 690 packages reads as failing while one with 689 reads as passing', () => {
  const at = withPlantedFile('Cargo.lock', plantedLockText(690), judgeLock);
  assert.equal(at.count, 690, `the planted lock holds 690 packages and grep counted ${at.count}`);
  assert.equal(at.passes, false, 'a lock with 690 packages reads as passing');
  const under = withPlantedFile('Cargo.lock', plantedLockText(689), judgeLock);
  assert.equal(under.count, 689, `the planted lock holds 689 packages and grep counted ${under.count}`);
  assert.equal(under.passes, true, 'a lock with 689 packages reads as failing');
});

test('#4980 AC1 planted: the base commit\'s root Cargo.lock, which holds 714 packages, reads as failing', () => {
  const text = execFileSync('git', ['show', `${BASE}:Cargo.lock`], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  const base = withPlantedFile('Cargo.lock', text, judgeLock);
  assert.equal(base.count, 714, `the base's Cargo.lock holds 714 packages and grep counted ${base.count}`);
  assert.equal(base.passes, false, 'the base\'s Cargo.lock with 714 packages reads as passing');
});
