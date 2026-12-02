import assert from 'node:assert/strict';
import test from 'node:test';
import { affected, cpuMs, dump, EMPTY, expectIdleStop, expectRead, notedAs, sandbox, TEST, timerFile, tree } from './helpers.mjs';

const TIMER = 'tests/fixture-4279-timer.test.mjs';

test("#4279.caf2a27b the look is read before the job's SIGTERM: the stop's record reads the file's process, its CPU between the looks included, and a runner whose look finds no process fails naming the empty look", TEST, async (t) => {
  const box = sandbox(t);
  const run = await affected(box, tree(box, { [TIMER]: timerFile(box) }), [TIMER]);
  const all = () => dump(box, run);
  expectIdleStop(box, run);
  const file = notedAs(box, 'file');
  assert.ok(file, `${TIMER} never noted its process, so this run proves nothing\n${all()}`);
  const lines = expectRead(box, run, file.pid, `${TIMER}'s own process, which ends on the job's SIGTERM`);
  assert.ok(lines.some((line) => cpuMs(line).length), `${EMPTY}: the line naming process ${file.pid} holds no CPU reading, so the look found the process already gone\n${lines.join('\n')}\n${all()}`);
});
