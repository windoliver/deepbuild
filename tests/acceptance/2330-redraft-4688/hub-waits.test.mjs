import { test } from 'node:test';
import { CLI_MS, answers, assert, connect, deep, ended, first, newRoot, sandbox, shown, stopStandIn, within } from './helpers.mjs';
import { judged } from './judge.mjs';

const C1 = '#2330.c6939f4f';
const C2 = '#2330.c4ac049d';
const C3 = '#2330.61815fcc';
const START_LIMIT_MS = 60;
const STOP_LIMIT_MS = 30;
const REPS = 3;
const HOLD_MS = 1_000;
const BEFORE_WAIT_ENDS_MS = 14_500;
const SLACK_MS = 10_500;
// deadline: each test's own bound, far past every wait inside it, each of which has its own deadline and message
const LONG = { timeout: 300_000 };

async function startLate(box) {
  let late = -Infinity;
  for (let k = 0; k < REPS; k++) {
    const root = newRoot(box, 'answers');
    const run = await ended(deep(box, root, 'start'), CLI_MS);
    const answer = first(root, 'answer');
    stopStandIn(root);
    assert.equal(run.status, 0, `the scene's own step: deep hub start --root beside a stand-in hub that answers must exit 0: ${shown(run)}`);
    assert.equal(run.stdout, 'The hub is up.\n', `the scene's own step: deep hub start --root says the hub is up: ${shown(run)}`);
    assert.ok(answer, `the scene's own step: the stand-in hub's socket never answered: ${shown(run)}`);
    late = Math.max(late, run.at - answer.t);
  }
  return late;
}

async function stopLate(box) {
  let late = -Infinity;
  for (let k = 0; k < REPS; k++) {
    const root = newRoot(box, 'answers');
    const started = await ended(deep(box, root, 'start'), CLI_MS);
    assert.equal(started.status, 0, `the scene's own step: deep hub start --root beside a stand-in hub must exit 0: ${shown(started)}`);
    const run = await ended(deep(box, root, 'stop'), CLI_MS);
    const exit = first(root, 'exit');
    stopStandIn(root);
    assert.equal(run.status, 0, `${C2} deep hub stop --root of a hub that stops must exit 0: ${shown(run)}`);
    assert.equal(run.stderr, '', `${C2} deep hub stop --root of a hub that stops says nothing on stderr: ${shown(run)}`);
    assert.ok(exit, `the scene's own step: the stand-in hub never reached its exit: ${shown(run)}`);
    late = Math.max(late, run.at - exit.t);
  }
  return late;
}

test(`${C1} with a hub whose socket answers 30 ms after its start, deep hub start --root returns within 60 ms of the socket's first answer`, LONG, async (t) => {
  const box = sandbox(t);
  await judged(t, `${C1} deep hub start --root, ms from the socket's first answer to the command's exit, the most of ${REPS} starts a run`, START_LIMIT_MS, () => startLate(box));
});

test(`${C2} deep hub stop --root returns within 30 ms of the hub's exit`, LONG, async (t) => {
  const box = sandbox(t);
  await judged(t, `${C2} deep hub stop --root, ms from the hub's exit to the command's exit, the most of ${REPS} stops a run`, STOP_LIMIT_MS, () => stopLate(box));
});

test(`${C2} deep hub stop --root never returns while the hub's socket still answers, though the connection that carried hub.stop closed`, LONG, async (t) => {
  const box = sandbox(t);
  const root = newRoot(box, 'held');
  const started = await ended(deep(box, root, 'start'), CLI_MS);
  assert.equal(started.status, 0, `the scene's own step: deep hub start --root beside a stand-in hub must exit 0: ${shown(started)}`);
  const observer = await connect(root.socket);
  observer.send({ hello: 'observer' });
  const stop = deep(box, root, 'stop');
  const asked = await observer.next(CLI_MS);
  assert.equal(asked?.event, 'stop-asked', `the scene's own step: the stand-in hub never got hub.stop from deep hub stop --root: ${JSON.stringify(asked)}`);
  const early = await within(stop.done, HOLD_MS);
  assert.equal(early, undefined, `${C2} deep hub stop --root returned while the hub's socket still answered: ${shown(early)}`);
  assert.ok(await answers(root.socket), "the scene's own step: the stand-in hub's socket must still answer while it is held");
  observer.send({ method: 'test.exit' });
  const done = await ended(stop, CLI_MS);
  assert.ok(first(root, 'exit'), `the scene's own step: the stand-in hub never reached its exit: ${shown(done)}`);
  assert.equal(done.status, 0, `${C2} once the hub is gone, deep hub stop --root exits 0: ${shown(done)}`);
  assert.equal(await answers(root.socket), false, `${C2} deep hub stop --root returned, and the hub's socket still answers`);
});

test(`${C3} a hub that never answers: deep hub start --root still fails at 15 s with today's message and exit 3`, LONG, async (t) => {
  const box = sandbox(t);
  const root = newRoot(box, 'never');
  const run = deep(box, root, 'start');
  const early = await within(run.done, BEFORE_WAIT_ENDS_MS);
  assert.ok(first(root, 'start'), `the scene's own step: deep hub start --root never started the stand-in hub: ${shown(early)}`);
  assert.equal(early, undefined, `${C3} deep hub start --root must still wait for the hub ${BEFORE_WAIT_ENDS_MS / 1000} s after it was run, before its 15 s end: ${shown(early)}`);
  const done = await ended(run, SLACK_MS);
  assert.equal(first(root, 'answer'), undefined, "the scene's own step: the stand-in hub must never answer");
  assert.ok(!done.stopped, `${C3} deep hub start --root must end by itself at 15 s, within ${(BEFORE_WAIT_ENDS_MS + SLACK_MS) / 1000} s of being run: ${shown(done)}`);
  assert.equal(done.status, 3, `${C3} deep hub start --root, when its hub never answers, must exit 3: ${shown(done)}`);
  assert.equal(done.stderr, `deep hub start: no hub answered at unix:${root.socket} within 15 s; see ${root.log}\n`, `${C3} deep hub start --root must fail with today's message`);
  assert.equal(done.stdout, '', `${C3} deep hub start --root prints nothing else`);
});
