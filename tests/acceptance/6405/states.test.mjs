import assert from 'node:assert/strict';
import test from 'node:test';
import { LONG, builds, notes, repository, runThrough, shown, states, testStep } from './helpers.mjs';

const WORDS = 'the sum is four, not five';
const testFile = (name, body) => `import assert from 'node:assert/strict';
import test from 'node:test';
import { note } from '../tools/note.mjs';
note('${name}');
${body}
`;
const PASS = "test('passes', () => assert.equal(2 + 2, 4));";

test('#6405.8ed7078b a test step reads PASS only when its tests ran and passed: a skipped or todo test, no test, a failed test and a step stopped at its bound never do, and a step whose build failed reads BLOCKED and does not run', LONG, async (t) => {
  const bodies = {
    'all-pass': PASS,
    'one-skipped': `${PASS}\ntest.skip('is skipped', () => {});`,
    'one-todo': `${PASS}\ntest.todo('is still to do');`,
    'no-test': '',
    'one-fails': `${PASS}\ntest('fails', () => assert.equal(2 + 2, 5));`,
    'past-bound': `${PASS}\ntest('never ends', () => new Promise(() => setInterval(() => {}, 1_000)));`,
    'unbuilt': PASS,
  };
  const box = repository(t, Object.fromEntries(Object.entries(bodies).map(([name, body]) => [`tests/${name}.test.mjs`, testFile(name, body)])));
  const steps = [
    builds,
    { ...builds, name: 'breaks', run: ['npm', 'run', 'broken'] },
    testStep('all-pass'), testStep('one-skipped'), testStep('one-todo'), testStep('no-test'), testStep('one-fails'),
    testStep('past-bound', { bound: 15 }),
    testStep('unbuilt', { needs: ['breaks'] }),
  ];
  const child = await runThrough(box, 'i6405states', steps);
  const read = states(box, 'i6405states', steps);
  const { 'one-todo': todo, 'one-fails': fails, breaks, builds: ok, ...exact } = read;
  assert.deepEqual(exact, { 'all-pass': 'PASS', 'one-skipped': 'INCONCLUSIVE', 'no-test': 'INCONCLUSIVE', 'past-bound': 'INCONCLUSIVE', unbuilt: 'BLOCKED' }, `steps read other states${shown(box, child)}`);
  for (const [name, state] of Object.entries({ 'one-todo': todo, 'one-fails': fails, breaks })) assert.ok(state && !['PASS', 'RED'].includes(state), `${name} reads ${state}${shown(box, child)}`);
  assert.deepEqual(notes(box, 'unbuilt'), [], `the step whose build failed ran${shown(box, child)}`);
  for (const name of Object.keys(bodies).filter((one) => one !== 'unbuilt')) assert.ok(notes(box, name).length, `${name} never ran, so its state shows nothing${shown(box, child)}`);
  assert.equal(child.exitCode, 1, `wait didn't exit 1${shown(box, child)}`);
});

test('#6405.f12c2c5c a step with fails reads RED only when a test fails at an assertion that prints those words: FAIL when it passes or fails with other words, INCONCLUSIVE when a file beside it could not be loaded', LONG, async (t) => {
  const box = repository(t, {
    'tests/red.test.mjs': testFile('red', `test('adds', () => assert.equal(2 + 2, 5, '${WORDS}'));`),
    'tests/passes-anyway.test.mjs': testFile('passes-anyway', `test('adds', () => { console.log('${WORDS}'); });`),
    'tests/other-words.test.mjs': testFile('other-words', `test('${WORDS}', () => { console.log('${WORDS}'); assert.equal(1, 2, 'one is not two'); });`),
    'tests/unloaded.test.mjs': "import './absent.mjs';\n",
  });
  const steps = [
    builds,
    testStep('red', { fails: WORDS }), testStep('passes-anyway', { fails: WORDS }), testStep('other-words', { fails: WORDS }),
    testStep('half-loaded', { fails: WORDS, run: ['node', '--test', 'tests/red.test.mjs', 'tests/unloaded.test.mjs'] }),
  ];
  const child = await runThrough(box, 'i6405fails', steps);
  const { builds: ok, ...read } = states(box, 'i6405fails', steps);
  assert.deepEqual(read, { red: 'RED', 'passes-anyway': 'FAIL', 'other-words': 'FAIL', 'half-loaded': 'INCONCLUSIVE' }, `steps read other states${shown(box, child)}`);
  assert.equal(notes(box, 'red').length, 2, `red.test.mjs didn't run in both of its steps${shown(box, child)}`);
});
