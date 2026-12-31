import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseWithoutHarness, makeWorld, referenceMacProblem, runLane, scriptedSessions } from './world.mjs';

const offReference = referenceMacProblem();
const onlyOnReference = offReference ? `a budget counts only on a reference Mac: ${offReference}` : false;
const onlyOffReference = offReference ? false : 'this machine is a reference Mac, where the lane counts its budgets';
const laneBoundMs = 15 * 60 * 1000;

function laneLine(result) {
  assert.equal(result.lanes.length, 1, `one harness budgets line, got ${result.lanes.length}; stderr: ${result.stderr.slice(-2000)}`);
  return result.lanes[0];
}

function sessionKeys(sessions) {
  return sessions.map(({ scenario, agent }) => `${scenario}/${agent}`).sort();
}

function assertNoRealAgent(result) {
  assert.equal(result.tripwireFired, '', 'the lane reached a claude or codex other than the fakes it was given');
}

function assertFakesRan(result, world) {
  assert.deepEqual(sessionKeys(result.runs), sessionKeys(scriptedSessions));
  for (const run of result.runs) assert.equal(run.launch?.argv?.[0], run.agent === 'codex' ? world.codex : world.claude, `run ${run.run} started ${run.launch?.argv?.[0]}`);
}

// deadline: the lane gets its ten-minute harness and the merge base's checkout before the test gives up
test('#48.0f909fd3 under the 60 s and 10-minute budgets a touched change passes the lane against the merge base, or is INITIAL when the base has no harness', { skip: onlyOnReference, timeout: laneBoundMs + 60000 }, async () => {
  const world = makeWorld();
  const result = await runLane(world, { timeoutMs: laneBoundMs });
  assertNoRealAgent(result);
  const lane = laneLine(result);
  assert.ok(['PASS', 'INITIAL'].includes(lane.status), `status ${lane.status}: ${lane.reason}`);
  assert.equal(result.code, 0);
  assert.deepEqual(lane.limits, { sessionMs: 60000, wholeMs: 600000 });
  assert.match(lane.baseCommit, /^[0-9a-f]{40}$/);
  assert.ok(lane.touched.includes('scripts/agent-harness.mjs'));
  assert.equal(lane.machine.reference, true);
  assert.deepEqual(lane.over, []);
  for (const run of result.runs) assert.equal(run.verdict, 'PASS', `${run.scenario}/${run.agent}: ${run.reason}`);
  assertFakesRan(result, world);
  assert.deepEqual(sessionKeys(lane.current.sessions), sessionKeys(scriptedSessions));
  for (const session of lane.current.sessions) assert.ok(session.elapsedMs > 0 && session.elapsedMs < 60000, `${session.scenario}/${session.agent} took ${session.elapsedMs} ms`);
  assert.ok(lane.current.wholeMs < 600000, `the whole harness took ${lane.current.wholeMs} ms`);
  assert.ok(lane.current.wholeMs >= Math.max(...lane.current.sessions.map((s) => s.elapsedMs)));
  if (lane.status === 'INITIAL') {
    assert.equal(lane.base, null);
    assert.match(lane.initialReason, /\S/);
  } else {
    assert.notEqual(lane.base, null);
    assert.deepEqual(sessionKeys(lane.base.sessions), sessionKeys(scriptedSessions));
  }
});

// deadline: the lane gets its four fake sessions, one of them 12 s long, before the test gives up
test('#48.0f909fd3 a scripted session over its budget fails the lane, naming that session and its limit', { skip: onlyOnReference, timeout: laneBoundMs + 60000 }, async () => {
  const world = makeWorld({ delayMs: { claudeJob: 12000 }, limits: { sessionMs: 8000, wholeMs: 600000 } });
  const result = await runLane(world, { base: baseWithoutHarness, timeoutMs: laneBoundMs });
  assertNoRealAgent(result);
  const lane = laneLine(result);
  assert.equal(lane.status, 'FAIL', `status ${lane.status}: ${lane.reason}`);
  assert.notEqual(result.code, 0);
  assert.match(lane.reason, /\S/);
  assert.equal(lane.budgets, world.budgets);
  assert.deepEqual(lane.limits, { sessionMs: 8000, wholeMs: 600000 });
  assertFakesRan(result, world);
  const over = lane.over.filter((entry) => entry.budget === 'session');
  assert.deepEqual(over.map((entry) => `${entry.scenario}/${entry.agent}`), ['read-only-job/claude']);
  assert.equal(over[0].limitMs, 8000);
  assert.ok(over[0].elapsedMs > 8000, `the slow job read ${over[0].elapsedMs} ms`);
  assert.equal(lane.over.some((entry) => entry.budget === 'whole'), false);
  const slow = lane.current.sessions.find((s) => s.scenario === 'read-only-job' && s.agent === 'claude');
  assert.ok(slow.elapsedMs > 8000);
});

// deadline: the lane gets its four fake sessions of about 8 s each before the test gives up
test('#48.0f909fd3 a whole harness over its budget fails the lane while every scripted session is under its own', { skip: onlyOnReference, timeout: laneBoundMs + 60000 }, async () => {
  const world = makeWorld({ delayMs: { turn: 4000, claudeJob: 8000, codexJob: 8000 }, limits: { sessionMs: 60000, wholeMs: 5000 } });
  const result = await runLane(world, { base: baseWithoutHarness, timeoutMs: laneBoundMs });
  assertNoRealAgent(result);
  const lane = laneLine(result);
  assert.equal(lane.status, 'FAIL', `status ${lane.status}: ${lane.reason}`);
  assert.notEqual(result.code, 0);
  assert.deepEqual(lane.limits, { sessionMs: 60000, wholeMs: 5000 });
  assertFakesRan(result, world);
  const whole = lane.over.filter((entry) => entry.budget === 'whole');
  assert.equal(whole.length, 1);
  assert.equal(whole[0].limitMs, 5000);
  assert.ok(whole[0].elapsedMs > 5000 && whole[0].elapsedMs === lane.current.wholeMs, `whole ${whole[0].elapsedMs} ms, current ${lane.current.wholeMs} ms`);
  assert.equal(lane.over.some((entry) => entry.budget === 'session'), false);
  for (const session of lane.current.sessions) assert.ok(session.elapsedMs < 60000);
});

// deadline: the lane gets its four fake sessions, one of them 12 s long, before the test gives up
test('#48.0f909fd3 off a reference Mac the lane is INCONCLUSIVE, says why, and still lists the session over its budget', { skip: onlyOffReference, timeout: laneBoundMs + 60000 }, async () => {
  const world = makeWorld({ delayMs: { claudeJob: 12000 }, limits: { sessionMs: 8000, wholeMs: 600000 } });
  const result = await runLane(world, { base: baseWithoutHarness, timeoutMs: laneBoundMs });
  assertNoRealAgent(result);
  const lane = laneLine(result);
  assert.equal(lane.status, 'INCONCLUSIVE', `status ${lane.status}: ${lane.reason}`);
  assert.notEqual(result.code, 0);
  assert.match(lane.reason, /\S/);
  assert.equal(lane.machine.reference, false);
  assert.match(lane.machine.why, /\S/);
  const over = lane.over.filter((entry) => entry.budget === 'session');
  assert.deepEqual(over.map((entry) => `${entry.scenario}/${entry.agent}`), ['read-only-job/claude']);
  assert.equal(over[0].limitMs, 8000);
});
