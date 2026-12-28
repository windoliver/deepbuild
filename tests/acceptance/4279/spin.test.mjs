import assert from 'node:assert/strict';
import { platform } from 'node:os';
import test from 'node:test';
import { affected, cpuMs, dump, expectIdleStop, expectRead, keptText, notedAs, reportOf, sandbox, SPIN, spinFile, TEST, tree } from './helpers.mjs';

const SPINNING = 'tests/fixture-4279/spin.test.ts';
const FULL = `${SPIN.suite} › ${SPIN.test}`;
const PROMISE_WORK = /RunMicrotasks|MicrotaskQueue|PromiseFulfillReactionJob|PromiseReactionJob|AsyncFunctionAwait|promise work/i;

test("#4279.508d908e a vitest test that spins in promise work gives no report, and its stopped job's record names the test by its full name, its process over 0.5 s of CPU between the looks, and a sample in promise work on a Mac or the missing sampler's name elsewhere", TEST, async (t) => {
  const box = sandbox(t);
  const run = await affected(box, tree(box, { [SPINNING]: spinFile(box) }), [SPINNING]);
  const all = () => dump(box, run);
  expectIdleStop(box, run);
  const worker = notedAs(box, 'file');
  assert.ok(worker, `${SPINNING} never noted its worker, so this run proves nothing\n${all()}`);

  assert.ok(run.stdout.includes(FULL), `the stop's message doesn't name the test in flight by its full name, "${FULL}"\n${all()}`);
  const lines = expectRead(box, run, worker.pid, "the vitest worker spinning in promise work");
  const cpu = lines.flatMap(cpuMs);
  assert.ok(cpu.some((ms) => ms > 500), `no line naming worker ${worker.pid} reads over 0.5 s of CPU between the looks (read: ${cpu.join(', ') || 'none'})\n${lines.join('\n')}\n${all()}`);
  assert.equal(reportOf(run, worker.pid), undefined, `a diagnostic report of worker ${worker.pid} was kept, though its loop never turns\n${all()}`);

  const record = `${lines.join('\n')}\n${keptText(run)}`;
  if (platform() === 'darwin') assert.match(record, PROMISE_WORK, `on a Mac the record holds no sample of worker ${worker.pid} whose main thread is in promise work\n${all()}`);
  else assert.ok(lines.some((line) => /\b(?:no|missing|not found|not installed)\b/i.test(line) && /\b(?:sample|perf|eu-stack|gdb|pstack|gstack|py-spy)\b/.test(line)), `on a host with no sampler, no line naming worker ${worker.pid} names the missing tool\n${all()}`);
});
