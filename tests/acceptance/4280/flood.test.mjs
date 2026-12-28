import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  affected, alive, BESIDE, goneAt, messages, RUN_LIMIT_MS, SIGKILL_AFTER_MS, bystander, count, CRITERION, dump, expectLastLine, expectStoppedForSize, FILL, FLOOD, FLOOD_MAX_BYTES, FLOOD_RUN_BOUND_MIN, floodFile, HEAD_MARK, logSize, MIB, MIDDLE_MARK,
  noted, notedAs, progressOf, QUOTE, resultOf, sandbox, SET_MIB, signalsSeen, STOP_MS, TAIL_MARK, tailOfLog, TEST, tree, until, vitestPass, wholeNumbers,
} from './helpers.mjs';

const box = sandbox(after);
let run, outsider, ready, childGone;

before(async () => {
  const fixture = tree(box, { [FLOOD]: floodFile(box, SET_MIB), [BESIDE]: vitestPass });
  outsider = bystander(box, ['--test', FLOOD]);
  const gone = goneAt(box, 'child', RUN_LIMIT_MS);
  run = await affected(box, fixture, [FLOOD, BESIDE], { extra: { DEEP_JOB_LOG_MIB: String(SET_MIB), DEEP_AFFECTED_MIN: String(FLOOD_RUN_BOUND_MIN) } });
  childGone = await gone;
  // deadline: a stopped process is given 5 s to leave the process table.
  await until(() => noted(box).filter(({ start }) => start).every(({ pid, start }) => !alive(pid, start)), 5_000);
  ready = true;
}, TEST);

test(`${CRITERION.flood} with the bound at 8 MiB, a node test printing 1 MiB lines without end is stopped within 15 s of passing it, the run ends with its last line and a non-zero exit, the file reads INCONCLUSIVE naming the bound and the log's size, and another job's file reads PASS`, TEST, () => {
  assert.ok(ready, 'the run never finished its setup');
  const all = () => dump(box, run);
  expectLastLine(box, run);
  const { passedAt, at } = progressOf(box) ?? {};
  assert.ok(passedAt, `the flooding file never passed the ${SET_MIB} MiB bound, so this run proves nothing\n${all()}`);
  assert.ok(at - passedAt <= STOP_MS, `the flooding file printed for ${((at - passedAt) / 1000).toFixed(1)} s after its log passed the ${SET_MIB} MiB bound, not stopped within ${STOP_MS / 1000} s\n${all()}`);
  expectStoppedForSize(box, run, FLOOD, SET_MIB);
  assert.equal(resultOf(run, BESIDE), 'PASS', `--results reads ${BESIDE}, another job's file in the same run, as ${resultOf(run, BESIDE)}, not PASS\n${all()}`);
});

test(`${CRITERION.quote} a stopped job's message holds its log's first and last 64 KiB and the count of bytes between them, and no line or --results entry holds more of the log than that`, TEST, () => {
  assert.ok(ready, 'the run never finished its setup');
  const all = () => dump(box, run);
  expectLastLine(box, run);
  const size = logSize(box);
  const quoted = messages(run.stdout);
  const last = [...tailOfLog(box).matchAll(RegExp(`${TAIL_MARK}(\\d+)`, 'g'))].at(-1)?.[0];
  const between = (message) => wholeNumbers(message).some((number) => number !== SET_MIB * MIB && number >= SET_MIB * MIB - 2 * QUOTE && number <= size - 2 * QUOTE);
  const stopped = quoted.filter((message) => message.includes(HEAD_MARK) && last && message.includes(last) && !message.includes(MIDDLE_MARK) && between(message));
  assert.ok(last, `the flooding test's log holds no line of its own in its last 64 KiB\n${all()}`);
  assert.ok(quoted.some((message) => message.includes(HEAD_MARK)), `no message quotes the log's first 64 KiB: ${HEAD_MARK} is missing\n${all()}`);
  assert.ok(quoted.some((message) => message.includes(last)), `no message quotes the log's last 64 KiB: ${last} is missing\n${all()}`);
  assert.ok(!run.stdout.includes(MIDDLE_MARK), `a message quotes the log from between its first and last 64 KiB: ${MIDDLE_MARK} is there\n${all()}`);
  assert.ok(stopped.length, `no one message holds the log's first and last 64 KiB and the count of bytes between them, a number from ${SET_MIB * MIB - 2 * QUOTE} to ${size - 2 * QUOTE} for a log of ${size} bytes\n${all()}`);
  for (const message of quoted) assert.ok(count(message, FILL) <= 2 * QUOTE, `a message holds ${count(message, FILL)} bytes of the log's fill, more than its first and last 64 KiB: ${message.slice(0, 200)}\n${all()}`);
  for (const entry of [...run.resultsFile?.files ?? [], ...run.resultsFile?.other ?? []]) assert.ok(count(JSON.stringify(entry), FILL) <= 2 * QUOTE, `a --results entry holds more of the log than its first and last 64 KiB: ${JSON.stringify(entry).slice(0, 200)}\n${all()}`);
  assert.ok(count(JSON.stringify(run.resultsFile ?? {}), FILL) <= 2 * QUOTE * Math.max(1, stopped.length), `--results holds more of the log than its stopped job's messages\n${all()}`);
});

test(`${CRITERION.sizeAtEnd} the flooding test's log ends within the bound and the 15 s that may follow it, never at the size it would reach printing until the run's bound`, TEST, () => {
  assert.ok(ready, 'the run never finished its setup');
  const size = logSize(box);
  assert.ok(size !== null && size <= FLOOD_MAX_BYTES(SET_MIB), `the flooding test's log reached ${size} bytes (${(size / MIB).toFixed(0)} MiB), past the ${SET_MIB} MiB bound and what 15 s more of printing adds (${FLOOD_MAX_BYTES(SET_MIB)} bytes)\n${dump(box, run)}`);
});

test(`${CRITERION.tree} once the flooding job is stopped, the process its test started is gone, and a process outside the job's tree that names the same file is never signalled`, TEST, () => {
  assert.ok(ready, 'the run never finished its setup');
  const all = () => dump(box, run);
  const flood = notedAs(box, 'flood'), child = notedAs(box, 'child');
  assert.ok(flood && child, `the flooding test never noted itself and its child, so this run proves nothing\n${all()}`);
  assert.ok(!alive(flood.pid, flood.start), `the flooding test's own process still runs 5 s after the run ended\n${all()}`);
  assert.ok(!alive(child.pid, child.start), `the process the flooding test started, in a process group of its own and deaf to SIGTERM, still runs 5 s after the run ended\n${all()}`);
  const { passedAt } = progressOf(box) ?? {};
  assert.ok(passedAt && childGone && childGone - passedAt <= STOP_MS + SIGKILL_AFTER_MS, `the process the flooding test started was gone ${childGone && passedAt ? `${((childGone - passedAt) / 1000).toFixed(1)} s` : 'never'} after the log passed the ${SET_MIB} MiB bound, not within the ${STOP_MS / 1000} s stop and the ${SIGKILL_AFTER_MS / 1000} s before SIGKILL\n${all()}`);
  assert.ok(alive(outsider.pid, outsider.start), `a process outside the job's tree, whose command names ${FLOOD}, was ended\n${all()}`);
  assert.deepEqual(signalsSeen(box), [], `a process outside the job's tree was signalled\n${all()}`);
});
