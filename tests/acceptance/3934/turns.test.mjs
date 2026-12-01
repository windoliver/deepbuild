import assert from 'node:assert/strict';
import test from 'node:test';
import { CORES, SLACK_MS, admittedRun, dump, entryOf, holdsStill, inLine, passedThrough, release, request, running, sandbox, setLoad, startOf, tableLog, until } from './helpers.mjs';

test('#3934.5b34efd5 an affected run asked behind a timed request that waits only on a load above the cores is admitted once the request stands aside, and its job is dealt a turn while the request still waits; when the load falls with the run holding its grant the log reads drain, and a job asked then gets no turn', { timeout: 5 * 60_000 }, async (t) => { // deadline: bounds a hung test; every wait inside has its own bound
  const LOAD = CORES + 4;
  const box = sandbox(t, { load: LOAD, asideMin: 0.1 });
  let run = null;
  const timed = request(box, 'timed', 'timed', { wait: 3 });
  const all = () => dump(box, timed, run);
  assert.ok(await inLine(box, (waiting) => waiting.timed >= 1, () => Boolean(startOf(box, 'timed')) || !running(timed)), `the timed request ${timed.named} never stood in line on an empty table at load ${LOAD} on ${CORES} cores\n${all()}`);

  run = admittedRun(box, 'run', [{ name: 'job-1', go: 'first' }, { name: 'job-2', go: 'second' }], { wait: 3 });
  await until(() => startOf(box, 'run') || !running(run) || !running(timed), box.asideMs + SLACK_MS); // deadline: the aside bound plus 30 s for the run's admission
  assert.ok(startOf(box, 'run'), `the run ${run.named} was not admitted within ${(box.asideMs + SLACK_MS) / 1000} s behind a timed request that no holder blocks and that waits only on the load, ${LOAD} on ${CORES} cores: with DEEP_THROTTLE_ASIDE_MIN at ${box.asideMs / 1000} s it never stood aside\n${all()}`);
  const aside = entryOf(box, timed, 'aside');
  assert.ok(aside && aside.load === LOAD && aside.cores === CORES, `the log holds no aside entry with the timed request's pid ${timed.pid}, the load ${LOAD} and the cores ${CORES}: ${JSON.stringify(aside)}\n${all()}`);
  assert.ok(aside.ms >= timed.asked + box.asideMs && startOf(box, 'run').at >= aside.ms, `the run's command started at ${startOf(box, 'run').at} and the request stood aside at ${aside.ms}, asked at ${timed.asked}: not the ${box.asideMs} ms of DEEP_THROTTLE_ASIDE_MIN first, then the stand aside, then the admission\n${all()}`);
  const admission = entryOf(box, run, 'granted');
  assert.ok(admission, `the log holds no granted entry for the run ${run.named}\n${all()}`);

  release(box, 'first');
  await until(() => startOf(box, 'job-1') || !running(run), SLACK_MS); // deadline: 30 s for a turn on a pool of 7 free tokens
  assert.ok(startOf(box, 'job-1') && running(timed) && !startOf(box, 'timed'), `${startOf(box, 'job-1') ? `the timed request ${timed.named} no longer waited when the run's job started, so nothing shows a turn dealt beside it` : `the run's job got no turn within ${SLACK_MS / 1000} s on a free pool while the timed request stood aside: it held the turn back`}\n${all()}`);
  assert.ok(tableLog(box).some((e) => e.event === 'turn' && e.run === admission.id), `the log holds no turn entry naming the run's grant ${admission.id}\n${all()}`);

  setLoad(box, CORES - 1);
  await until(() => entryOf(box, timed, 'drain') || !running(timed), SLACK_MS); // deadline: 30 s for the request's next look at the load
  const drain = entryOf(box, timed, 'drain');
  assert.ok(drain && drain.id === aside.id && !startOf(box, 'timed'), `with the load fallen to ${CORES - 1} on ${CORES} cores and the run's grant in its way, ${startOf(box, 'timed') ? 'the timed request was granted beside the run' : `the log holds no drain entry with the timed request's pid ${timed.pid} and its id ${aside.id}: ${JSON.stringify(drain)}`}\n${all()}`);

  release(box, 'second');
  await until(() => passedThrough(box, 'job-2') || !running(run), SLACK_MS); // deadline: 30 s for the run's second job to ask through the run's grant
  assert.ok(passedThrough(box, 'job-2'), `the run's second job never asked through the run's grant (the log's passed entry)\n${all()}`);
  assert.ok(await holdsStill(() => !startOf(box, 'job-2') && !startOf(box, 'timed') && running(timed), 2_000), `${startOf(box, 'job-2') ? 'a job asked while the timed request drained again was dealt a turn' : 'the timed request stopped draining while the run held its grant'}\n${all()}`); // deadline: 2 s of watching for a turn that must not come
});
