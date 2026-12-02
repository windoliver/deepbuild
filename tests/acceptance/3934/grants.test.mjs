import assert from 'node:assert/strict';
import test from 'node:test';
import { CORES, SLACK_MS, dump, endedWithin, endOf, entriesOf, entryOf, finish, holdsStill, inLine, request, running, sandbox, setLoad, startOf, until } from './helpers.mjs';

test('#3934.5b34efd5 a build and a plain test asked behind a timed request that waits only on a load at the cores start once it has stood aside for DEEP_THROTTLE_ASIDE_MIN and not before, the log reading aside; once the load is below the cores it is granted, and while it holds its grant a build and a test asked beside it start only when it is given back', { timeout: 5 * 60_000 }, async (t) => { // deadline: bounds a hung test; every wait inside has its own bound
  const box = sandbox(t, { load: CORES, asideMin: 0.1 });
  let build = null, plain = null, lateBuild = null, lateTest = null;
  const timed = request(box, 'timed', 'timed', { wait: 3, mode: 'hold' });
  const all = () => dump(box, timed, build, plain, lateBuild, lateTest);
  assert.ok(await inLine(box, (waiting) => waiting.timed >= 1, () => Boolean(startOf(box, 'timed')) || !running(timed)), `the timed request ${timed.named} never stood in line on an empty table at load ${CORES} on ${CORES} cores\n${all()}`);

  build = request(box, 'build', 'build', { wait: 3, mode: 'hold' });
  plain = request(box, 'test', 'plain', { wait: 3, mode: 'hold' });
  await until(() => (startOf(box, 'build') && startOf(box, 'plain')) || !running(timed) || !running(build) || !running(plain), box.asideMs + SLACK_MS); // deadline: the aside bound plus 30 s for the grants to start
  const begun = [startOf(box, 'build'), startOf(box, 'plain')];
  assert.ok(begun[0] && begun[1], `${[!begun[0] && `the build ${build.named}`, !begun[1] && `the plain test ${plain.named}`].filter(Boolean).join(' and ')} did not start within ${(box.asideMs + SLACK_MS) / 1000} s behind a timed request that no holder blocks and that waits only on the load, ${CORES} on ${CORES} cores: with DEEP_THROTTLE_ASIDE_MIN at ${box.asideMs / 1000} s it never stood aside\n${all()}`);

  const asides = entriesOf(box, timed, 'aside');
  assert.equal(asides.length, 1, `the log holds ${asides.length} aside entries with the timed request's pid ${timed.pid}, not 1\n${all()}`);
  const [aside] = asides;
  assert.ok(typeof aside.id === 'string' && aside.id.length > 0 && aside.load === CORES && aside.cores === CORES, `the log's aside entry does not read the request's id, the load ${CORES} and the cores ${CORES}: ${JSON.stringify(aside)}\n${all()}`);
  assert.ok(aside.ms >= timed.asked + box.asideMs, `the timed request stood aside ${aside.ms - timed.asked} ms after it was asked, before DEEP_THROTTLE_ASIDE_MIN's ${box.asideMs} ms had passed\n${all()}`);
  for (const [k, name] of ['build', 'plain'].entries()) assert.ok(begun[k].at >= aside.ms, `${name}'s command started at ${begun[k].at}, before the timed request stood aside at ${aside.ms}\n${all()}`);
  assert.ok(running(timed) && !startOf(box, 'timed') && !entryOf(box, timed, 'granted'), `the timed request ${timed.named} did not go on waiting at load ${CORES} on ${CORES} cores once it stood aside\n${all()}`);

  finish(box, 'build');
  finish(box, 'plain');
  assert.deepEqual([await endedWithin(build, SLACK_MS), await endedWithin(plain, SLACK_MS)], [0, 0], `the build and the plain test did not both end with 0 once told to stop\n${all()}`);
  setLoad(box, CORES - 1);
  await until(() => startOf(box, 'timed') || !running(timed), SLACK_MS); // deadline: 30 s for a grant once nothing is held and the load is below the cores
  const granted = entryOf(box, timed, 'granted');
  assert.ok(startOf(box, 'timed') && granted, `the timed request standing aside was not granted within ${SLACK_MS / 1000} s of the load falling to ${CORES - 1} on ${CORES} cores with no grant held\n${all()}`);
  assert.equal(granted.id, aside.id, `the aside entry's id is not the timed request's own, the one its granted entry reads\n${all()}`);

  lateBuild = request(box, 'build', 'late-build', { wait: 3 });
  lateTest = request(box, 'test', 'late-test', { wait: 3 });
  const stopped = () => Boolean(startOf(box, 'late-build')) || Boolean(startOf(box, 'late-test')) || !running(lateBuild) || !running(lateTest) || !running(timed);
  await inLine(box, (waiting) => waiting.build >= 1 && waiting.test >= 1, stopped);
  assert.ok(await holdsStill(() => !stopped(), 2_000), `while the timed grant was held, ${startOf(box, 'late-build') ? 'a build asked beside it started' : startOf(box, 'late-test') ? 'a plain test asked beside it started' : 'a request beside it left the line, or the timed command ended'}: a held timed grant is not exclusive\n${all()}`); // deadline: 2 s of watching for a start that must not come

  finish(box, 'timed');
  await until(() => startOf(box, 'late-build') && startOf(box, 'late-test'), SLACK_MS); // deadline: 30 s for the two grants once timed is given back
  const freed = endOf(box, 'timed');
  for (const name of ['late-build', 'late-test']) assert.ok(freed && startOf(box, name)?.at >= freed.at, `${name}'s command ${startOf(box, name) ? `started at ${startOf(box, name).at}, before the timed command ended at ${freed?.at}` : `did not start within ${SLACK_MS / 1000} s of the timed grant going back`}\n${all()}`);
  assert.deepEqual([await endedWithin(lateBuild, SLACK_MS), await endedWithin(lateTest, SLACK_MS), await endedWithin(timed, SLACK_MS)], [0, 0, 0], `the two late requests and the timed request did not all end with 0\n${all()}`);
});
