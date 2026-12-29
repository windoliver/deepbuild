import assert from 'node:assert/strict';
import test from 'node:test';
import { LONG, builds, notNamedAsNotRun, notes, repository, runThrough, shown, states, testStep, words } from './helpers.mjs';

const testFile = (body) => `import assert from 'node:assert/strict';
import test from 'node:test';
import { note } from '../tools/note.mjs';
${body}
`;
const PASS = "test('passes', () => assert.equal(2 + 2, 4));";
const later = ['later-one', 'later-two'];

test('#6405.88e55eaa a step with endsRun that reads FAIL or INCONCLUSIVE ends the run with exit 1 and each later step named as not run, one that passes does not, and the same plan without endsRun runs the later steps', LONG, async (t) => {
  const box = repository(t, {
    'tests/passes-first.test.mjs': testFile(PASS),
    'tests/one-fails.test.mjs': testFile("test('fails', () => assert.equal(2 + 2, 5));"),
    'tests/one-skipped.test.mjs': testFile(`${PASS}\ntest.skip('is skipped', () => {});`),
    'tests/later-one.test.mjs': testFile(`note('later-one');\n${PASS}`),
    'tests/later-two.test.mjs': testFile(`note('later-two');\n${PASS}`),
  });
  const planOf = (cheap, more) => [builds, testStep('passes-first', more), testStep(cheap, more), ...later.map((name) => testStep(name))];
  for (const [run, cheap, state] of [['i6405endsfail', 'one-fails', 'FAIL'], ['i6405endsskip', 'one-skipped', 'INCONCLUSIVE']]) {
    const steps = planOf(cheap, { endsRun: true });
    const child = await runThrough(box, run, steps);
    const read = states(box, run, steps);
    assert.deepEqual([read['passes-first'], read[cheap]], ['PASS', state], `the run didn't go on past a step with endsRun that passed, to the one that ends it${shown(box, child)}`);
    assert.deepEqual(later.filter((name) => notes(box, name).length), [], `steps after ${cheap}, which reads ${state}, ran${shown(box, child)}`);
    assert.deepEqual(notNamedAsNotRun(box, run, steps, later), [], `the later steps aren't named as not run${shown(box, child)}`);
    assert.deepEqual(words(box, run), ['START', 'RESULT', 'END'], `the ended run didn't write its lines${shown(box, child)}`);
    assert.equal(child.exitCode, 1, `wait didn't exit 1${shown(box, child)}`);
  }
  const steps = planOf('one-fails', {});
  const child = await runThrough(box, 'i6405goeson', steps);
  assert.deepEqual(later.map((name) => [notes(box, name).length, states(box, 'i6405goeson', steps)[name]]), [[1, 'PASS'], [1, 'PASS']], `the same plan without endsRun didn't run its later steps${shown(box, child)}`);
});
