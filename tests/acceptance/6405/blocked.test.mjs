import assert from 'node:assert/strict';
import test from 'node:test';
import { LONG, builds, moveBranch, notes, repository, result, rows, runThrough, shown, testStep, words } from './helpers.mjs';

const PASSES = `import test from 'node:test';
import { note } from '../tools/note.mjs';
note('tested');
test('passes', () => {});
`;
const ranNothing = (box, run, child, steps) => {
  assert.deepEqual(words(box, run), ['START', 'RESULT', 'END'], `the run didn't write START, RESULT and END once each, in order${shown(box, child)}`);
  assert.match(result(box, run), /\bBLOCKED\b/, `the RESULT doesn't read BLOCKED${shown(box, child)}`);
  assert.deepEqual(notes(box), [], `a step ran${shown(box, child)}`);
  assert.deepEqual(Object.values(rows(result(box, run), steps)).filter(({ state }) => ['PASS', 'RED'].includes(state)), [], `a step that didn't run reads as if it had${shown(box, child)}`);
  assert.equal(child.exitCode, 1, `wait didn't exit 1${shown(box, child)}`);
};

test('#6405.64baeba1 a run whose branch has moved off the plan\'s head reads BLOCKED with the sha it moved to, runs no step and writes START, RESULT and END', LONG, async (t) => {
  const box = repository(t, { 'tests/passes.test.mjs': PASSES });
  const moved = moveBranch(box);
  const steps = [builds, testStep('passes')];
  const child = await runThrough(box, 'i6405moved', steps);
  ranNothing(box, 'i6405moved', child, steps);
  assert.ok(result(box, 'i6405moved').includes(moved.slice(0, 7)), `the RESULT doesn't name ${moved}, where the branch is now${shown(box, child)}`);
});

test('#6405.64baeba1 a run whose trial merge conflicts reads BLOCKED with the file named, runs no step, not even one at its head, and writes START, RESULT and END', LONG, async (t) => {
  const box = repository(t, { 'tests/passes.test.mjs': PASSES }, { onMain: { 'shared.txt': 'as main has it\n' }, onHead: { 'shared.txt': 'as the change has it\n' } });
  const steps = [builds, testStep('passes'), { ...builds, name: 'trial-builds', at: 'trial' }, testStep('trial-passes', { at: 'trial', run: ['node', '--test', 'tests/passes.test.mjs'], needs: ['trial-builds'] })];
  const child = await runThrough(box, 'i6405conflict', steps);
  ranNothing(box, 'i6405conflict', child, steps);
  assert.ok(result(box, 'i6405conflict').includes('shared.txt'), `the RESULT doesn't name shared.txt, the file in conflict${shown(box, child)}`);
});
