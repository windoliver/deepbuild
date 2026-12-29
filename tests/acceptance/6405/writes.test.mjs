import assert from 'node:assert/strict';
import test from 'node:test';
import { LONG, builds, cloneOf, notes, repository, runThrough, shown, states, testStep } from './helpers.mjs';

const WRITES = `import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { root } from '../tools/note.mjs';
test('writes in its tree', () => {
  writeFileSync(join(root, 'shared.txt'), 'changed by the step\\n');
  writeFileSync(join(root, 'left-behind.txt'), 'left by the step\\n');
});
`;
const LOOKS = `import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { note, root } from '../tools/note.mjs';
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
test('looks at its tree', () => note('looks', { status: git('status', '--porcelain', '--untracked-files=all'), commit: git('rev-parse', 'HEAD') }));
`;

test('#6405.3a2507f6 a step that writes in its tree reads INVALID, what it wrote is a commit at refs/kept/<run>/<step> in the run\'s clone, and the next step finds the tree clean at its commit', LONG, async (t) => {
  const box = repository(t, { 'tests/writes.test.mjs': WRITES, 'tests/looks.test.mjs': LOOKS });
  const run = 'i6405writes', steps = [builds, testStep('writes'), testStep('looks')];
  const child = await runThrough(box, run, steps);
  const { writes, looks } = states(box, run, steps);
  assert.deepEqual({ writes, looks }, { writes: 'INVALID', looks: 'PASS' }, `the steps read other states${shown(box, child)}`);
  assert.deepEqual(notes(box, 'looks').map(({ status, commit }) => ({ status, commit })), [{ status: '', commit: box.head }], `the next step didn't find its tree clean at the plan's head${shown(box, child)}`);
  const clone = cloneOf(box, run);
  assert.ok(clone, `the run's folder holds no clone${shown(box, child)}`);
  const kept = `refs/kept/${run}/writes`, git = (...args) => box.git('-C', clone, ...args);
  assert.equal(git('for-each-ref', '--format=%(refname) %(objecttype)', 'refs/kept/'), `${kept} commit`, `the clone keeps other refs than one commit for the step that wrote${shown(box, child)}`);
  assert.equal(git('show', `${kept}:shared.txt`), 'changed by the step', 'the kept commit lacks the change to a tracked file');
  assert.equal(git('show', `${kept}:left-behind.txt`), 'left by the step', 'the kept commit lacks the new file');
});
