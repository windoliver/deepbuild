import assert from 'node:assert/strict';
import test from 'node:test';
import { CORES, SLACK_MS, dump, endedWithin, endOf, entriesOf, finish, holdsStill, inLine, request, running, sandbox, setLoad, startOf, until } from './helpers.mjs';

test('#3934.5b34efd5 a timed request standing aside drains again when the load falls below the cores with a build that started beside it still held: the log reads drain, a build asked then does not start, the request does not stand aside again while the holder is in its way though the load is back above the cores, and DEEP_THROTTLE_ASIDE_MIN starts again once the holder ends', { timeout: 6 * 60_000 }, async (t) => { // deadline: bounds a hung test; every wait inside has its own bound
  const LOAD = 2 * CORES;
  const box = sandbox(t, { load: LOAD, asideMin: 0.1 });
  let held = null, next = null;
  const timed = request(box, 'timed', 'timed', { wait: 5 });
  const all = () => dump(box, timed, held, next);
  const asides = () => entriesOf(box, timed, 'aside');
  const drains = () => entriesOf(box, timed, 'drain');
  assert.ok(await inLine(box, (waiting) => waiting.timed >= 1, () => Boolean(startOf(box, 'timed')) || !running(timed)), `the timed request ${timed.named} never stood in line on an empty table at load ${LOAD} on ${CORES} cores\n${all()}`);

  held = request(box, 'build', 'held', { wait: 5, mode: 'hold' });
  await until(() => startOf(box, 'held') || !running(held) || !running(timed), box.asideMs + SLACK_MS); // deadline: the aside bound plus 30 s for the build's grant
  assert.ok(startOf(box, 'held') && asides().length === 1, `${startOf(box, 'held') ? `the log holds ${asides().length} aside entries with the timed request's pid ${timed.pid}, not 1` : `the build ${held.named} did not start within ${(box.asideMs + SLACK_MS) / 1000} s behind a timed request that no holder blocks and that waits only on the load, ${LOAD} on ${CORES} cores: with DEEP_THROTTLE_ASIDE_MIN at ${box.asideMs / 1000} s it never stood aside`}\n${all()}`);
  const [aside] = asides();
  assert.equal(drains().length, 0, `the log reads drain before the load fell\n${all()}`);

  setLoad(box, CORES - 1);
  await until(() => drains().length || !running(timed), SLACK_MS); // deadline: 30 s for the request's next look at the load
  assert.ok(drains().length === 1 && drains()[0].id === aside.id && !startOf(box, 'timed'), `with the load fallen to ${CORES - 1} on ${CORES} cores and the build's grant in its way, ${startOf(box, 'timed') ? 'the timed request was granted beside the build' : `the log holds no one drain entry with the timed request's pid ${timed.pid} and its id ${aside.id}: ${JSON.stringify(drains())}`}\n${all()}`);

  next = request(box, 'build', 'next', { wait: 5 });
  const moved = () => Boolean(startOf(box, 'next')) || Boolean(startOf(box, 'timed')) || !running(next) || !running(timed) || !running(held);
  await inLine(box, (waiting) => waiting.build >= 1, moved);
  assert.ok(await holdsStill(() => !moved(), 2_000), `${startOf(box, 'next') ? 'a build asked while the timed request drained again started' : 'the timed request, the held build or the build in line did not stay as they were'}\n${all()}`); // deadline: 2 s of watching for a start that must not come

  setLoad(box, LOAD);
  assert.ok(await holdsStill(() => !moved() && asides().length === 1, box.asideMs + 2_000), `with the load back at ${LOAD} on ${CORES} cores and the first build still held, ${asides().length > 1 ? 'the timed request stood aside again, though a holder was in its way at every look' : startOf(box, 'next') ? 'the build in line started' : 'the timed request, the held build or the build in line did not stay as they were'}\n${all()}`); // deadline: the aside bound and 2 s more of watching for a stand aside that must not come

  finish(box, 'held');
  await until(() => (asides().length > 1 && startOf(box, 'next')) || !running(next) || !running(timed), box.asideMs + SLACK_MS); // deadline: the aside bound plus 30 s for the build's grant
  const freed = endOf(box, 'held');
  assert.ok(freed && asides().length === 2 && asides()[1].id === aside.id, `once the held build ended, with the load at ${LOAD} on ${CORES} cores, the log did not come to hold a second aside entry of the same request within ${(box.asideMs + SLACK_MS) / 1000} s: ${JSON.stringify(asides())}\n${all()}`);
  assert.ok(asides()[1].ms >= freed.at + box.asideMs, `the request stood aside again ${asides()[1].ms - freed.at} ms after its holder's command ended: DEEP_THROTTLE_ASIDE_MIN's ${box.asideMs} ms did not start again once nothing blocked it\n${all()}`);
  assert.ok(startOf(box, 'next')?.at >= asides()[1].ms, `the build in line ${startOf(box, 'next') ? `started at ${startOf(box, 'next').at}, before the request stood aside again at ${asides()[1].ms}` : 'did not start once the request stood aside again'}\n${all()}`);
  assert.equal(await endedWithin(next, SLACK_MS), 0, `the build ${next.named} did not end with 0\n${all()}`);
  assert.ok(running(timed) && !startOf(box, 'timed'), `the timed request did not go on waiting at load ${LOAD} on ${CORES} cores\n${all()}`);
});
