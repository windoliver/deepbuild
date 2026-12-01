import assert from 'node:assert/strict';
import test from 'node:test';
import { CORES, SLACK_MS, dump, endedWithin, endOf, entriesOf, entryOf, finish, holdsStill, inLine, request, running, sandbox, setLoad, startOf, until } from './helpers.mjs';

test('#3934.5b34efd5 a timed request under a load that stays above the cores stands aside for the rest of its wait, a build asked behind it starting meanwhile, and ends with INCONCLUSIVE no grant; the build that started beside it is not marked as its blocker, so the next timed request, at a load below the cores, still stops a new build until that build ends and it has run', { timeout: 6 * 60_000 }, async (t) => { // deadline: bounds a hung test; every wait inside has its own bound
  const LOAD = 3 * CORES, WAIT_MIN = 0.75;
  const box = sandbox(t, { load: LOAD, asideMin: 0.1 });
  let held = null, after = null, next = null;
  const timed = request(box, 'timed', 'timed', { wait: WAIT_MIN });
  const all = () => dump(box, timed, held, after, next);
  assert.ok(await inLine(box, (waiting) => waiting.timed >= 1, () => Boolean(startOf(box, 'timed')) || !running(timed)), `the timed request ${timed.named} never stood in line on an empty table at load ${LOAD} on ${CORES} cores\n${all()}`);

  held = request(box, 'build', 'held', { wait: 5, mode: 'hold' });
  await until(() => startOf(box, 'held') || !running(held) || !running(timed), box.asideMs + SLACK_MS); // deadline: the aside bound plus 30 s for the build's grant
  const aside = entryOf(box, timed, 'aside');
  assert.ok(startOf(box, 'held') && aside && running(timed), `the build ${held.named} ${startOf(box, 'held') ? 'started, but not beside a timed request standing aside (no aside entry in the log, or the request had left the line)' : `did not start within ${(box.asideMs + SLACK_MS) / 1000} s`} behind a timed request that no holder blocks and that waits only on the load, ${LOAD} on ${CORES} cores: with DEEP_THROTTLE_ASIDE_MIN at ${box.asideMs / 1000} s it never stood aside\n${all()}`);
  assert.ok(aside.ms >= timed.asked + box.asideMs && startOf(box, 'held').at >= aside.ms, `the build's command started at ${startOf(box, 'held').at} and the request stood aside at ${aside.ms}, asked at ${timed.asked}: not the ${box.asideMs} ms of DEEP_THROTTLE_ASIDE_MIN first, then the stand aside, then the grant\n${all()}`);

  const status = await endedWithin(timed, WAIT_MIN * 60_000 + SLACK_MS); // deadline: the request's own wait plus 30 s
  assert.ok(status === 3 && new RegExp(`^INCONCLUSIVE no grant: no timed grant came within ${WAIT_MIN} min`, 'm').test(timed.output()) && !startOf(box, 'timed'), `the timed request did not end with exit 3 and INCONCLUSIVE no grant once its ${WAIT_MIN} min ran out at load ${LOAD} on ${CORES} cores (exit ${status}${startOf(box, 'timed') ? ', its command started' : ''})\n${all()}`);
  assert.ok(timed.ended >= timed.asked + WAIT_MIN * 60_000, `the timed request left the line ${timed.ended - timed.asked} ms after it was asked, before its wait of ${WAIT_MIN} min: its wait did not run on while it stood aside\n${all()}`);
  assert.ok(entriesOf(box, timed, 'aside').length === 1 && entriesOf(box, timed, 'drain').length === 0 && running(held), `while the load stayed at ${LOAD} on ${CORES} cores the request did not stand aside once and for the rest of its wait (aside entries: ${entriesOf(box, timed, 'aside').length}, drain entries: ${entriesOf(box, timed, 'drain').length}), or the build beside it ended\n${all()}`);

  setLoad(box, CORES - 1);
  after = request(box, 'timed', 'after', { wait: 3 });
  const early = () => Boolean(startOf(box, 'after')) || !running(after) || !running(held);
  assert.ok(await inLine(box, (waiting) => waiting.timed >= 1, early), `the next timed request ${after.named} never stood in line behind the held build at load ${CORES - 1} on ${CORES} cores\n${all()}`);
  next = request(box, 'build', 'next', { wait: 3 });
  const moved = () => early() || Boolean(startOf(box, 'next')) || !running(next);
  await inLine(box, (waiting) => waiting.build >= 1, moved);
  assert.ok(await holdsStill(() => !moved(), 2_000), `${startOf(box, 'next') ? 'a build asked behind the next timed request, which waits on the held build at a load below the cores, started: the request that stood aside marked the build that started beside it as its blocker, so drains are off' : 'the next timed request, the held build or the build in line did not stay as they were'}\n${all()}`); // deadline: 2 s of watching for a start that must not come

  finish(box, 'held');
  await until(() => startOf(box, 'after') || startOf(box, 'next') || !running(after), SLACK_MS); // deadline: 30 s for the timed grant once its holder ends
  const freed = endOf(box, 'held');
  assert.ok(freed && startOf(box, 'after')?.at >= freed.at, `the next timed request ${startOf(box, 'after') ? `started at ${startOf(box, 'after').at}, before the held build's command ended at ${freed?.at}` : `was not granted within ${SLACK_MS / 1000} s of the held build ending`}\n${all()}`);
  await until(() => startOf(box, 'next') || !running(next), SLACK_MS); // deadline: 30 s for the build's grant once the timed grant is given back
  const done = endOf(box, 'after');
  assert.ok(done && startOf(box, 'next')?.at >= done.at, `the build in line ${startOf(box, 'next') ? `started at ${startOf(box, 'next').at}, before the timed command ended at ${done?.at}` : `did not start within ${SLACK_MS / 1000} s of the timed grant going back`}\n${all()}`);
  assert.deepEqual([await endedWithin(after, SLACK_MS), await endedWithin(next, SLACK_MS)], [0, 0], `the next timed request and the build behind it did not both end with 0\n${all()}`);
});
