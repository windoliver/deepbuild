import assert from 'node:assert/strict';
import test from 'node:test';
import { CORES, SLACK_MS, dump, endedWithin, endOf, entryOf, finish, holdsStill, inLine, request, running, sandbox, setLoad, startOf, until } from './helpers.mjs';

test('#3934.5b34efd5 once a timed request that waits only on the load has stood aside for a DEEP_THROTTLE_ASIDE_MIN of 0.5, a build asked behind it starts, and so does a build asked behind a second timed request that has just joined the line behind it; once the load is below the cores the first in line is granted first, the second only when the first is given back, and a build asked meanwhile only when both are', { timeout: 6 * 60_000 }, async (t) => { // deadline: bounds a hung test; every wait inside has its own bound
  const box = sandbox(t, { load: CORES, asideMin: 0.5 });
  let second = null, build = null, behind = null, late = null;
  const first = request(box, 'timed', 'first', { wait: 5, mode: 'hold' });
  const all = () => dump(box, first, second, build, behind, late);
  const granted = () => Boolean(startOf(box, 'first')) || Boolean(startOf(box, 'second'));
  assert.ok(await inLine(box, (waiting) => waiting.timed >= 1, () => granted() || !running(first)), `the first timed request ${first.named} never stood in line on an empty table at load ${CORES} on ${CORES} cores\n${all()}`);

  build = request(box, 'build', 'build', { wait: 5 });
  await until(() => startOf(box, 'build') || !running(build) || !running(first), box.asideMs + SLACK_MS); // deadline: the aside bound plus 30 s for the build's grant
  assert.ok(startOf(box, 'build'), `the build ${build.named} did not start within ${(box.asideMs + SLACK_MS) / 1000} s behind a timed request that no holder blocks and that waits only on the load, ${CORES} on ${CORES} cores: with DEEP_THROTTLE_ASIDE_MIN at ${box.asideMs / 1000} s it never stood aside\n${all()}`);
  const aside = entryOf(box, first, 'aside');
  assert.ok(aside && aside.load === CORES && aside.cores === CORES, `the log holds no aside entry with the first timed request's pid ${first.pid}, the load ${CORES} and the cores ${CORES}: ${JSON.stringify(aside)}\n${all()}`);
  assert.ok(aside.ms >= first.asked + box.asideMs && startOf(box, 'build').at >= aside.ms, `the build's command started at ${startOf(box, 'build').at} and the first request stood aside at ${aside.ms}, asked at ${first.asked}: not the ${box.asideMs} ms of DEEP_THROTTLE_ASIDE_MIN first, then the stand aside, then the grant\n${all()}`);
  assert.equal(await endedWithin(build, SLACK_MS), 0, `the build ${build.named} did not end with 0\n${all()}`);

  second = request(box, 'timed', 'second', { wait: 5, mode: 'hold' });
  assert.ok(await inLine(box, (waiting) => waiting.timed >= 2, () => granted() || !running(first) || !running(second)), `the two timed requests never stood in line together at load ${CORES} on ${CORES} cores\n${all()}`);
  behind = request(box, 'build', 'behind', { wait: 5 });
  await until(() => startOf(box, 'behind') || !running(behind) || !running(first) || !running(second), box.asideMs / 2); // deadline: half the aside bound, so the second in line has not waited its own bound out
  assert.ok(startOf(box, 'behind'), `the build ${behind.named} did not start within ${box.asideMs / 2000} s behind a second timed request in line behind the first, which stands aside: the second in line stopped it\n${all()}`);
  assert.equal(await endedWithin(behind, SLACK_MS), 0, `the build ${behind.named} did not end with 0\n${all()}`);
  assert.ok(!granted() && running(first) && running(second), `a timed request was granted, or left the line, at load ${CORES} on ${CORES} cores\n${all()}`);

  setLoad(box, CORES - 1);
  await until(() => granted() || !running(first) || !running(second), SLACK_MS); // deadline: 30 s for a grant once nothing is held and the load is below the cores
  assert.ok(startOf(box, 'first') && !startOf(box, 'second'), `with the load at ${CORES - 1} on ${CORES} cores and no grant held, ${startOf(box, 'second') ? 'the second timed request in line was granted' : `no timed request was granted within ${SLACK_MS / 1000} s`}, not the first in line, which had stood aside and kept its place\n${all()}`);
  assert.equal(entryOf(box, first, 'granted')?.id, aside.id, `the aside entry's id is not the first request's own, the one its granted entry reads\n${all()}`);

  late = request(box, 'build', 'late', { wait: 5 });
  const beside = () => Boolean(startOf(box, 'second')) || Boolean(startOf(box, 'late')) || !running(second) || !running(late);
  await inLine(box, (waiting) => waiting.build >= 1, () => beside() || !running(first));
  assert.ok(await holdsStill(() => !beside() && running(first), 2_000), `while the first timed grant was held, ${startOf(box, 'second') ? 'the second timed request was granted' : startOf(box, 'late') ? 'a build asked beside it started' : 'a request beside it left the line, or the timed command ended'}: a held timed grant is not exclusive\n${all()}`); // deadline: 2 s of watching for a start that must not come

  finish(box, 'first');
  await until(() => beside(), SLACK_MS); // deadline: 30 s for the next grant once the first timed grant is given back
  const freed = endOf(box, 'first');
  assert.ok(freed && startOf(box, 'second')?.at >= freed.at && !startOf(box, 'late'), `once the first timed grant was given back, ${startOf(box, 'late') ? 'the build started while a timed request was still in line' : `the second timed request ${startOf(box, 'second') ? `started at ${startOf(box, 'second').at}, before the first's command ended at ${freed?.at}` : `was not granted within ${SLACK_MS / 1000} s`}`}\n${all()}`);
  assert.ok(await holdsStill(() => !startOf(box, 'late') && running(late) && running(second), 2_000), `while the second timed grant was held, ${startOf(box, 'late') ? 'a build asked beside it started' : 'the build left the line, or the timed command ended'}: a held timed grant is not exclusive\n${all()}`); // deadline: 2 s of watching for a start that must not come

  finish(box, 'second');
  await until(() => startOf(box, 'late') || !running(late), SLACK_MS); // deadline: 30 s for the build's grant once the second timed grant is given back
  const done = endOf(box, 'second');
  assert.ok(done && startOf(box, 'late')?.at >= done.at, `the late build's command ${startOf(box, 'late') ? `started at ${startOf(box, 'late').at}, before the second timed command ended at ${done?.at}` : `did not start within ${SLACK_MS / 1000} s of the second timed grant going back`}\n${all()}`);
  assert.deepEqual([await endedWithin(late, SLACK_MS), await endedWithin(first, SLACK_MS), await endedWithin(second, SLACK_MS)], [0, 0, 0], `the late build and the two timed requests did not all end with 0\n${all()}`);
});
