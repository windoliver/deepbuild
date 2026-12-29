import assert from 'node:assert/strict';
import test from 'node:test';
import { LONG, MINUTE, ask, builds, go, inFolder, leftInFolder, notNamedAsNotRun, notes, over, plan, queue, repository, shown, states, testStep, until, wait, words } from './helpers.mjs';

const HOLDS = `import { spawn } from 'node:child_process';
import test from 'node:test';
import { note } from '../tools/note.mjs';
test('holds', async () => {
  spawn(process.execPath, ['tools/stays.mjs'], { detached: true, stdio: 'ignore' });
  note('holds');
  await new Promise(() => setInterval(() => {}, 1_000));
});
`;
const LATER = `import test from 'node:test';
import { note } from '../tools/note.mjs';
note('later');
test('passes', () => {});
`;

test('#6405.347eefa9 a TERM in the middle of a step ends with RESULT and END, the step INCONCLUSIVE, the later steps named as not run and none of its processes left, one in a group of its own too', LONG, async (t) => {
  const box = repository(t, { 'tests/holds.test.mjs': HOLDS, 'tests/later-one.test.mjs': LATER, 'tests/later-two.test.mjs': LATER, 'tools/stays.mjs': "import { note } from './note.mjs';\nnote('stays');\nsetInterval(() => {}, 1_000);\n" });
  const run = 'i6405stop', steps = [builds, testStep('holds'), testStep('later-one'), testStep('later-two')];
  plan(box, run, steps);
  queue(box, ask(run, 60), go(run, 30));
  const child = wait(box, run);
  await until(box, () => notes(box, 'stays').length || over(child), 5 * MINUTE);
  const mine = [...notes(box, 'holds'), ...notes(box, 'stays')].map(({ pid }) => pid);
  assert.equal(mine.length, 2, `the step never got to its middle${shown(box, child)}`);
  assert.deepEqual(mine.filter((pid) => !inFolder(box, run).includes(pid)), [], `the step's processes don't work in the run's folder, so finding none there later shows nothing${shown(box, child)}`);

  process.kill(child.pid, 'SIGTERM');
  await until(box, () => over(child), 2 * MINUTE);
  assert.ok(over(child), `wait never ended after its TERM${shown(box, child)}`);
  assert.deepEqual(await leftInFolder(box, run), [], `processes of the stopped step are left${shown(box, child)}`);
  assert.equal(child.exitCode, 143, `wait didn't exit 143${shown(box, child)}`);
  assert.deepEqual(words(box, run), ['START', 'RESULT', 'END'], `the stopped run didn't end with RESULT and END${shown(box, child)}`);
  assert.equal(states(box, run, steps).holds, 'INCONCLUSIVE', `the stopped step reads otherwise${shown(box, child)}`);
  assert.deepEqual(notNamedAsNotRun(box, run, steps, ['later-one', 'later-two']), [], `the later steps aren't named as not run${shown(box, child)}`);
  assert.deepEqual(notes(box, 'later'), [], `a later step ran after the stop${shown(box, child)}`);
});
