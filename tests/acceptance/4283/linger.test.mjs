import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { affected, ALONE, alive, childLeft, dump, expectLingerEnded, IDLE_MIN, LANE, later, LINGER_MIN, role, sandbox, TEST, timerLeft, tree, until } from './helpers.mjs';

const TIMER = `${ALONE}/a-timer.test.mjs`;
const CHILD = `${ALONE}/a-child.test.mjs`;
const LATER = `${ALONE}/b-later.test.mjs`;

test('#4283.381a8e93 #4283.7616b553 a node job of two files whose first passes its two tests and leaves a timer re-arming every 25 ms ends by itself: the first file reads FAIL naming that its tests ended and its process did not, its tests and the second file pass, and the run reaches its last line', TEST, async (t) => {
  const box = sandbox(t);
  const fixture = tree(box, { [`${ALONE}/lane.json`]: LANE, [TIMER]: timerLeft(box), [LATER]: later(box) });
  const file = join(box.dir, 'results.json');
  const run = await affected(box, fixture, [`--results=${file}`, TIMER, LATER], { DEEP_JOB_LINGER_MIN: String(LINGER_MIN), DEEP_JOB_IDLE_MIN: String(IDLE_MIN) });
  await expectLingerEnded(box, run, file, { lingering: TIMER, later: LATER });
});

test('#4283.d61fe5e9 #4283.7616b553 a file that leaves a child process running reads FAIL the same way, its job goes on, and the PID its fixture wrote names no process once the file is ended', TEST, async (t) => {
  const box = sandbox(t);
  const fixture = tree(box, { [`${ALONE}/lane.json`]: LANE, [CHILD]: childLeft(box), [LATER]: later(box) });
  const file = join(box.dir, 'results.json');
  const run = await affected(box, fixture, [`--results=${file}`, CHILD, LATER], { DEEP_JOB_LINGER_MIN: String(LINGER_MIN), DEEP_JOB_IDLE_MIN: String(IDLE_MIN) });
  const [child] = role(box, 'child');
  assert.ok(!run.limited, `affected.mjs did not end by itself: ${CHILD}, whose tests had ended, held its job\n${dump(box, run, file)}`);
  assert.ok(child, `${CHILD} never noted the child it leaves, so this run proves nothing\n${dump(box, run, file)}`);
  await until(() => !alive(child.pid, child.start), 50);
  assert.equal(alive(child.pid, child.start), false, `the child ${CHILD} left, pid ${child.pid}, still runs after its file was ended and the run ended\n${dump(box, run, file)}`);
  await expectLingerEnded(box, run, file, { lingering: CHILD, later: LATER });
});
