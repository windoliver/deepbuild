import assert from 'node:assert/strict';
import test from 'node:test';
import { affected, cpuMs, dump, expectIdleStop, expectRead, notedAs, reportOf, sandbox, TEST, timerFile, tree } from './helpers.mjs';

const TIMER = 'tests/fixture-4279-timer.test.mjs';

const dueWithin = (report, ms) => report.libuv.some((handle) => handle.type === 'timer' && handle.is_active && handle.is_referenced !== false && handle.firesInMsFromNow <= ms);
const saysTimerWithin = (line, ms) => line.split(/[,;]/).some((clause) => /timer/i.test(clause) && !/cpu/i.test(clause) && [...clause.matchAll(/(\d+(?:\.\d+)?)\s*ms\b/g)].some(([, value]) => Number(value) <= ms));

test("#4279.8104cca4 a node file that leaves a timer re-arming every 25 ms is stopped for standing still, and the stop's record names the file's process, under 100 ms of CPU between the looks, and a live timer due within 25 ms", TEST, async (t) => {
  const box = sandbox(t);
  const run = await affected(box, tree(box, { [TIMER]: timerFile(box) }), [TIMER]);
  const all = () => dump(box, run);
  expectIdleStop(box, run);
  const file = notedAs(box, 'file');
  assert.ok(file, `${TIMER} never noted its process, so this run proves nothing\n${all()}`);

  const lines = expectRead(box, run, file.pid, `${TIMER}'s own process`);
  const cpu = lines.flatMap(cpuMs);
  assert.ok(cpu.length, `no line naming process ${file.pid} gives its CPU between the looks\n${lines.join('\n')}\n${all()}`);
  assert.ok(cpu.every((ms) => ms < 100), `process ${file.pid}, which only waits on its timer, reads ${cpu.join(', ')} ms of CPU between the looks, not under 100 ms\n${lines.join('\n')}\n${all()}`);

  const report = reportOf(run, file.pid);
  assert.ok((report && dueWithin(report, 25)) || lines.some((line) => saysTimerWithin(line, 25)), `the record names no live timer of process ${file.pid} due within 25 ms, in the stop's message or a report kept beside the job's log\n${lines.join('\n')}\n${all()}`);
});
