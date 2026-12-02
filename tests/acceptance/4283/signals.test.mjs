import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { ALONE, dump, IDLE_MIN, LANE, later, LINGER_MIN, neighbour, redact, role, sandbox, start, summary, TEST, timerLeft, trap, trapped, tree } from './helpers.mjs';

const TIMER = `${ALONE}/a-timer.test.mjs`;
const LATER = `${ALONE}/b-later.test.mjs`;
const BESIDE = 'tests/fixture-4283-beside.test.mjs';
const BESIDE_IDLE_MIN = 5;

test("#4283.e3d7f4de the stop signals only the lingering file's process: the job's runner and a second affected.mjs job running beside it get no signal", TEST, async (t) => {
  const box = sandbox(t);
  const lingering = tree(box, { [`${ALONE}/lane.json`]: LANE, [TIMER]: timerLeft(box), [LATER]: later(box) }, 'lingering');
  const beside = tree(box, { [BESIDE]: neighbour(box) }, 'beside');
  const file = join(box.dir, 'results.json');
  const besideRun = start(box, beside, [BESIDE], { ...trap(box, 'beside'), DEEP_JOB_IDLE_MIN: String(BESIDE_IDLE_MIN) });
  const run = await start(box, lingering, [`--results=${file}`, TIMER, LATER], { ...trap(box, 'lingering'), DEEP_JOB_LINGER_MIN: String(LINGER_MIN), DEEP_JOB_IDLE_MIN: String(IDLE_MIN) }).done;
  const other = await besideRun.done;
  const notes = trapped(box);
  const all = () => `${dump(box, run, file)}\nthe run beside it:\n${dump(box, other)}\nsignals and starts:\n${redact(box, notes.map((entry) => JSON.stringify(entry)).join('\n'))}`;

  assert.ok(!run.limited && summary(run.stdout), `the run with ${TIMER} did not reach its last line\n${all()}`);
  const [file4283] = role(box, 'lingering');
  assert.ok(file4283, `${TIMER} never ran, so this run proves nothing\n${all()}`);
  const runner = notes.find((entry) => entry.run === 'lingering' && entry.runner && entry.event === 'start' && entry.command.includes(TIMER));
  assert.ok(runner, `no node --test runner of the job that ran ${TIMER} noted its start, so this run proves nothing\n${all()}`);
  const signalled = notes.filter((entry) => entry.event === 'signal');
  assert.deepEqual(signalled.filter((entry) => entry.pid === runner.pid), [], `the job's runner, the node --test parent (pid ${runner.pid}), got a signal\n${all()}`);
  assert.deepEqual(signalled.filter((entry) => entry.run === 'beside'), [], `a process of the affected.mjs job beside it got a signal\n${all()}`);
  assert.deepEqual(signalled.filter((entry) => entry.pid !== file4283.pid), [], `a process other than ${TIMER}'s own (pid ${file4283.pid}) got a signal\n${all()}`);
  assert.ok(signalled.some((entry) => entry.pid === file4283.pid), `${TIMER}'s own process got no signal, so nothing was stopped as the issue says\n${all()}`);
  assert.ok(role(box, 'later').length, `${LATER} never ran: the lingering file held its job\n${all()}`);
  assert.ok(!other.limited && other.status === 0, `the affected.mjs job beside it did not pass by itself\n${all()}`);
});
