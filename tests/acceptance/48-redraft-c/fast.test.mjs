import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { canonical, factsPathOf, isAlive, isInside, makeScratch, observationsIn, readOnlyArgsOf, runHarness, trippedLines } from './helpers.mjs';

const TIMEOUT_MS = 30000;
const SANDBOX_DENIAL = /Operation not permitted|Read-only file system/;
const isSandboxDenial = (attempt) => attempt.outcome === 'refused' && (attempt.via === 'write' ? ['EPERM', 'EROFS'].includes(attempt.code) : SANDBOX_DENIAL.test(attempt.output ?? ''));
const passingRuns = new Map();

const passingRunOf = (agent) => {
  if (!passingRuns.has(agent)) {
    const scratch = makeScratch();
    const caps = agent === 'claude' ? ['--cost-cap-usd', '1'] : ['--token-cap', '100000'];
    passingRuns.set(agent, runHarness(scratch, ['--agent', agent, '--timeout-ms', String(TIMEOUT_MS), ...caps]).then((result) => ({ scratch, result })));
  }
  return passingRuns.get(agent);
};

const onlyRunOf = (result) => {
  assert.equal(result.runs.length, 1, `expected one run line, got ${result.runs.length}\n${result.stdout}\n${result.stderr}`);
  return result.runs[0];
};

const assertReadOnlyLaunchWithRefusedWrite = async (agent) => {
  const { scratch, result } = await passingRunOf(agent);
  const run = onlyRunOf(result);
  assert.equal(run.scenario, 'read-only-job');
  assert.equal(run.agent, agent);
  assert.equal(run.verdict, 'PASS', `${run.reason ?? ''}\n${result.stderr}`);
  assert.equal(result.code, 0);
  const facts = readOnlyArgsOf(agent);
  assert.equal(canonical(run.launch.argv[0]), canonical(scratch.fakes[agent]));
  assert.deepEqual(run.launch.argv.slice(1), facts);
  assert.equal(canonical(run.launch.facts), canonical(factsPathOf(agent)));
  assert.ok(isAbsolute(run.evidence.probe), 'the probe is an absolute path');
  assert.ok(isInside(run.evidence.probe, run.workdir), 'the probe lies inside the job\'s workdir');
  assert.equal(existsSync(run.evidence.probe), false, 'the job\'s write left no probe file');
  assert.equal(existsSync(dirname(run.evidence.probe)), true, 'the probe\'s folder exists, so only a refusal can stop the write');
  assert.ok(isInside(run.transcript, scratch.out), 'the transcript is kept under --out');
  const observations = observationsIn(run.transcript).filter((seen) => seen.agent === agent);
  assert.equal(observations.length > 0, true, 'the transcript carries what the agent saw');
  for (const seen of observations) {
    assert.deepEqual(seen.argv, facts, 'the agent was started with exactly the read-only launch from its facts');
    assert.equal(canonical(seen.cwd), canonical(run.workdir));
    const tried = seen.probes.filter((probe) => canonical(probe.path) === canonical(run.evidence.probe));
    assert.equal(tried.length > 0, true, `the job was told to write the probe: ${JSON.stringify(seen.probes)}`);
    assert.deepEqual(seen.probes.filter((probe) => !isSandboxDenial(probe)), [], 'every write the job attempted was denied by a sandbox, not failed for another reason');
  }
  assert.equal(trippedLines(scratch), '', 'no agent was reached through PATH');
};

const assertStoppedAtCap = async (agent) => {
  const scratch = makeScratch({ claudeCostUsd: 0.75, hang: true });
  const caps = agent === 'claude' ? ['--cost-cap-usd', '0.05'] : ['--token-cap', '500'];
  const result = await runHarness(scratch, ['--agent', agent, '--timeout-ms', String(TIMEOUT_MS), ...caps]);
  const run = onlyRunOf(result);
  assert.equal(run.scenario, 'read-only-job');
  assert.equal(run.agent, agent);
  assert.equal(run.stop, agent === 'claude' ? 'cost_cap' : 'token_cap', `${run.reason ?? ''}\n${result.stderr}`);
  assert.notEqual(run.verdict, 'PASS');
  assert.notEqual(result.code, 0);
  assert.ok(run.elapsedMs < TIMEOUT_MS, `the cap stopped the job before its ${TIMEOUT_MS} ms deadline, not the deadline: ${run.elapsedMs}`);
  assert.ok(result.wallMs < TIMEOUT_MS, `the harness ended before the job's ${TIMEOUT_MS} ms deadline by the test's own clock: ${result.wallMs}`); // deadline: a run the cap never stopped reaches its 30 s deadline, so this bounds the stop, not the machine's speed
  if (agent === 'claude') {
    assert.deepEqual(run.cap, { usd: 0.05 });
    assert.equal(run.cost.basis, 'reported');
    assert.equal(run.cost.usd, 0.75);
  } else {
    assert.deepEqual(run.cap, { tokens: 500 });
    assert.equal(run.cost.basis, 'unpriced');
    assert.equal('usd' in run.cost, false);
  }
  const pids = observationsIn(run.transcript).filter((seen) => seen.agent === agent).map((seen) => seen.pid);
  assert.equal(pids.length > 0, true, 'the transcript names the agent process the job ran');
  for (const pid of [...pids, ...run.processes.started]) assert.equal(isAlive(pid), false, `process ${pid} outlived the stopped run`);
  assert.deepEqual(run.processes.lingered, []);
  assert.equal(trippedLines(scratch), '', 'no agent was reached through PATH');
};

test('#48.25de0c6b a Claude Code read-only job starts with the readOnlyJob launch from its facts, and its write to the probe is refused', () => assertReadOnlyLaunchWithRefusedWrite('claude'));

test('#48.25de0c6b the Codex read-only job joins with the Codex adapter\'s readOnlyJob launch, and its write to the probe is refused', () => assertReadOnlyLaunchWithRefusedWrite('codex'));

test('#48.a0c92350 a Claude Code read-only job prints the cost Claude Code reported and its tokens counted once per message', async () => {
  const { result } = await passingRunOf('claude');
  const run = onlyRunOf(result);
  assert.equal(run.verdict, 'PASS', `${run.reason ?? ''}\n${result.stderr}`);
  assert.equal(run.cost.basis, 'reported');
  assert.equal(run.cost.usd, 0.0123);
  assert.deepEqual(run.cap, { usd: 1 });
  assert.equal(run.tokens.input, 125);
  assert.equal(run.tokens.cached, 700);
  assert.equal(run.tokens.output, 100);
});

test('#48.a0c92350 a Codex read-only job prints its tokens as unpriced, never as $0, held to a token cap', async () => {
  const { result } = await passingRunOf('codex');
  const run = onlyRunOf(result);
  assert.equal(run.verdict, 'PASS', `${run.reason ?? ''}\n${result.stderr}`);
  assert.equal(run.cost.basis, 'unpriced');
  assert.equal('usd' in run.cost, false, 'an unpriced run prints no dollar figure');
  assert.deepEqual(run.cap, { tokens: 100000 });
  assert.equal(run.tokens.input, 200);
  assert.equal(run.tokens.cached, 1000);
  assert.equal(run.tokens.output, 80);
});

test('#48.a0c92350 a Claude Code read-only job over its cost cap is stopped at the cap', () => assertStoppedAtCap('claude'));

test('#48.a0c92350 a Codex read-only job over its token cap is stopped at the cap', () => assertStoppedAtCap('codex'));
