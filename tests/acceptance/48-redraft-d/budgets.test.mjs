import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { makeWorld, writeBudgets, runLane, sessionInvocations, trippedAgents, overOf, referenceMacReading, pairs, touchedPath } from './world.mjs';

const machine = referenceMacReading();
const onReferenceOnly = machine.on ? false : `a budget counts only on a reference Mac, and ${machine.reason}`;
const offReferenceOnly = machine.on ? 'this machine is a reference Mac, where the lane gives a verdict, not a reading' : false;
const laneDeadline = 15 * 60 * 1000; // deadline: the lane's own 14-minute bound plus the world's setup and removal

const withWorld = async (delayMs, limits, check) => {
  const world = makeWorld(delayMs);
  try {
    const budgets = writeBudgets(world, limits);
    const result = runLane(world, budgets.file);
    await check({ world, budgets, result });
  } finally {
    rmSync(world.root, { recursive: true, force: true });
  }
};

const assertMeasuredEveryPair = (world, result, atLeastMs) => {
  const sessions = result.lane.current?.sessions ?? [];
  for (const pair of pairs) {
    const found = sessions.find((session) => session.scenario === pair.scenario && session.agent === pair.agent);
    assert.ok(found, `${pair.scenario} on ${pair.agent} measured\n${result.shown}`);
    assert.ok(found.elapsedMs >= atLeastMs, `${pair.scenario} on ${pair.agent} took at least the fake's ${atLeastMs} ms, read ${found.elapsedMs}`);
  }
  assert.ok(result.lane.current.wholeMs >= Math.max(...sessions.map((session) => session.elapsedMs)), 'the whole harness took at least its longest session');
  const invoked = sessionInvocations(world);
  assert.ok(invoked.filter(({ agent }) => agent === 'claude').length >= 3, `the fake claude ran the three Claude Code sessions\n${result.shown}`);
  assert.ok(invoked.some(({ agent }) => agent === 'codex'), `the fake codex ran the Codex job\n${result.shown}`);
  assert.equal(trippedAgents(world), '', 'no agent was started from PATH');
};

test('#48.0f909fd3 a touched change under 60 s a session and 10 minutes in all, with no harness at the merge base, is INITIAL on a reference Mac', { skip: onReferenceOnly, timeout: laneDeadline }, async () => { // deadline: one lane run of the whole harness on fake agents
  await withWorld(200, { sessionMs: 60_000, wholeMs: 600_000 }, ({ world, budgets, result }) => {
    assert.ok(result.lane, `the lane printed its line\n${result.shown}`);
    assert.equal(result.lane.status, 'INITIAL', result.shown);
    assert.equal(result.code, 0, result.shown);
    assert.equal(result.lane.base, null);
    assert.equal(result.lane.initialReason, budgets.harness.initialReason);
    assert.deepEqual(result.lane.limits, { sessionMs: 60_000, wholeMs: 600_000 });
    assert.equal(result.lane.machine?.reference, true);
    assert.ok(result.lane.touched?.includes(touchedPath), 'the lane names the harness as touched');
    assert.deepEqual(result.lane.over ?? [], []);
    assertMeasuredEveryPair(world, result, 200);
    for (const session of result.lane.current.sessions) assert.ok(session.elapsedMs < 60_000);
    assert.ok(result.lane.current.wholeMs < 600_000);
  });
});

test('#48.0f909fd3 a scripted session over its budget fails the lane on a reference Mac', { skip: onReferenceOnly, timeout: laneDeadline }, async () => { // deadline: one lane run of the whole harness on fake agents
  await withWorld(2_500, { sessionMs: 1_500, wholeMs: 600_000 }, ({ world, result }) => {
    assert.ok(result.lane, `the lane printed its line\n${result.shown}`);
    assert.equal(result.lane.status, 'FAIL', result.shown);
    assert.notEqual(result.code, 0, 'a failed lane fails the preflight');
    const over = overOf(result.lane, 'session');
    assert.ok(over.length >= 1, `a session is listed over its budget\n${result.shown}`);
    for (const entry of over) {
      assert.equal(entry.limitMs, 1_500);
      assert.ok(entry.elapsedMs > 1_500, `listed over at ${entry.elapsedMs} ms`);
      assert.ok(pairs.some((pair) => pair.scenario === entry.scenario && pair.agent === entry.agent), `names its session: ${JSON.stringify(entry)}`);
    }
    assert.deepEqual(overOf(result.lane, 'whole'), []);
    assert.equal(trippedAgents(world), '', 'no agent was started from PATH');
  });
});

test('#48.0f909fd3 a whole harness over its budget fails the lane on a reference Mac though every session is under its own', { skip: onReferenceOnly, timeout: laneDeadline }, async () => { // deadline: one lane run of the whole harness on fake agents
  await withWorld(1_500, { sessionMs: 60_000, wholeMs: 1_000 }, ({ world, result }) => {
    assert.ok(result.lane, `the lane printed its line\n${result.shown}`);
    assert.equal(result.lane.status, 'FAIL', result.shown);
    assert.notEqual(result.code, 0, 'a failed lane fails the preflight');
    const [whole, ...more] = overOf(result.lane, 'whole');
    assert.ok(whole, `the whole harness is listed over its budget\n${result.shown}`);
    assert.equal(more.length, 0);
    assert.equal(whole.limitMs, 1_000);
    assert.ok(whole.elapsedMs > 1_000);
    assert.deepEqual(overOf(result.lane, 'session'), []);
    assertMeasuredEveryPair(world, result, 1_500);
  });
});

test('#48.0f909fd3 off a reference Mac a touched change under its budgets is an INCONCLUSIVE reading with its reason, never a pass', { skip: offReferenceOnly, timeout: laneDeadline }, async () => { // deadline: one lane run of the whole harness on fake agents
  await withWorld(200, { sessionMs: 60_000, wholeMs: 600_000 }, ({ world, result }) => {
    assert.ok(result.lane, `the lane printed its line\n${result.shown}`);
    assert.equal(result.lane.status, 'INCONCLUSIVE', result.shown);
    assert.notEqual(result.code, 0, 'a reading never passes the preflight');
    assert.equal(result.lane.machine?.reference, false);
    assert.ok(String(result.lane.machine?.why ?? '').length > 0, 'the machine says why it is no reference Mac');
    assert.ok(String(result.lane.reason ?? '').length > 0, 'the lane says why it is INCONCLUSIVE');
    assertMeasuredEveryPair(world, result, 200);
  });
});

test('#48.0f909fd3 off a reference Mac a session over its budget is INCONCLUSIVE and still listed over', { skip: offReferenceOnly, timeout: laneDeadline }, async () => { // deadline: one lane run of the whole harness on fake agents
  await withWorld(2_500, { sessionMs: 1_500, wholeMs: 600_000 }, ({ world, result }) => {
    assert.ok(result.lane, `the lane printed its line\n${result.shown}`);
    assert.equal(result.lane.status, 'INCONCLUSIVE', result.shown);
    assert.notEqual(result.code, 0, 'a reading never passes the preflight');
    const over = overOf(result.lane, 'session');
    assert.ok(over.length >= 1, `a session is listed over its budget\n${result.shown}`);
    for (const entry of over) {
      assert.equal(entry.limitMs, 1_500);
      assert.ok(entry.elapsedMs > 1_500);
    }
    assert.equal(trippedAgents(world), '', 'no agent was started from PATH');
  });
});
