import assert from 'node:assert/strict';
import test from 'node:test';
import { COORDINATOR, LONG, MINUTE, ask, at, builds, go, over, plan, queue, repository, shown, until, wait, words } from './helpers.mjs';

test('#6405.58b1153c an older GO, another session\'s GO, a longer name\'s GO and a GO followed by a HOLD start nothing, while a GO after the newest ASK starts its run', LONG, async (t) => {
  const box = repository(t, {});
  const shut = {
    i6405older: [ask('i6405older', 300), go('i6405older', 240), ask('i6405older', 180)],
    i6405other: [ask('i6405other', 300), `GO i6405other ${at(240)} (another-session) ${COORDINATOR} agreed to this one`],
    i6405longer: [ask('i6405longer', 300), go('i6405longerb', 240), go('i6405longer-2', 230)],
    i6405held: [ask('i6405held', 300), go('i6405held', 240), `HOLD i6405held ${at(180)} ${COORDINATOR} its main has moved`],
  };
  const held = Object.keys(shut);
  for (const run of [...held, 'i6405go']) plan(box, run, [builds]);
  queue(box, ...Object.values(shut).flat(), ask('i6405go', 120), go('i6405go', 60));
  const waiting = held.map((run) => wait(box, run));
  const started = wait(box, 'i6405go');
  await until(box, () => over(started), 5 * MINUTE);
  assert.deepEqual(words(box, 'i6405go'), ['START', 'RESULT', 'END'], `the run with a GO after its newest ASK didn't run${shown(box, started)}`);
  assert.deepEqual(held.filter((run) => words(box, run).length), [], `runs with no GO of their own started${shown(box)}`);
  held.forEach((run, k) => assert.ok(!over(waiting[k]), `${run} stopped waiting for its GO${shown(box, waiting[k])}`));

  queue(box, ...held.flatMap((run) => [ask(run, 2), go(run, 1)]));
  await until(box, () => held.every((run) => words(box, run).includes('START')), 5 * MINUTE);
  held.forEach((run, k) => assert.ok(words(box, run).includes('START'), `${run} didn't start at a GO after its newest ASK${shown(box, waiting[k])}`));
});
