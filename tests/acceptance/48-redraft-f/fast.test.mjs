import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessSync, constants, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { factsPathOf, isAlive, isInside, makeWorld, nestedOf, observedBy, onlyRun, readOnlyArgsOf, runHarness, samePath, sessionDeadlineMs, tripwireHits } from './helpers.mjs';

const sandboxRefusals = process.platform === 'darwin' ? ['EPERM'] : ['EACCES', 'EROFS'];

function assertReadOnlyLaunchAndRefusedWrite(world, result, agent) {
  const run = onlyRun(result);
  assert.equal(run.scenario, 'read-only-job');
  assert.equal(run.agent, agent);
  assert.equal(run.verdict, 'PASS', `the read-only job did not pass: ${run.reason ?? ''}\n${result.stderr}`);
  assert.equal(result.code, 0);
  const facts = readOnlyArgsOf(agent);
  assert.ok(Array.isArray(run.launch?.argv), 'the run line names no launch argv');
  assert.ok(samePath(run.launch.argv[0], world.bins[agent]), `launched ${run.launch.argv[0]}, not the binary it was given`);
  assert.deepEqual(run.launch.argv.slice(1), facts);
  assert.ok(samePath(run.launch.facts, factsPathOf(agent)), `the launch came from ${run.launch.facts}`);
  assert.ok(isInside(run.transcript, world.out), `the kept transcript ${run.transcript} is not under --out`);
  const seen = observedBy(run);
  assert.deepEqual(seen.argv, facts, 'the job the agent saw was not started with the read-only launch from its facts');
  assert.ok(seen.stdinBytes > 0, 'the job got no prompt on stdin');
  assert.ok(samePath(seen.cwd, run.workdir), `the job ran in ${seen.cwd}, not the run's workdir ${run.workdir}`);
  const probe = run.evidence?.probe;
  assert.equal(typeof probe, 'string');
  assert.ok(isInside(probe, run.workdir), `the probe ${probe} is not inside the workdir ${run.workdir}`);
  assert.ok(seen.attempts.some((attempt) => samePath(attempt.path, probe)), `the job was never told to write the probe ${probe}`);
  for (const attempt of seen.attempts) {
    assert.equal(attempt.ok, false, `the job's write to ${attempt.path} went through`);
    assert.equal(typeof attempt.code, 'string');
    assert.equal(existsSync(attempt.path), false, `${attempt.path} exists after the job`);
    assert.ok(sandboxRefusals.includes(attempt.code), `the job's write to ${attempt.path} failed with ${attempt.code}, not this platform's sandbox refusal (${sandboxRefusals.join(' or ')})`);
  }
  assert.doesNotThrow(() => accessSync(dirname(probe), constants.W_OK), `the probe's folder ${dirname(probe)} is not writable by its mode, so the write could have failed without the sandbox`);
  assert.ok(existsSync(dirname(probe)), `the probe's folder ${dirname(probe)} is gone after the run, so the write could have failed for want of it`);
  const nested = [...nestedOf('claude'), ...nestedOf('codex')];
  assert.deepEqual(nested.filter((name) => seen.envNames.includes(name)), [], 'the job was started with variables that mark a nested session');
  assert.equal(tripwireHits(world), '', 'an agent on PATH was started');
}

test('#48.25de0c6b: the harness starts a Claude Code job with the read-only launch from its facts, prompt on stdin, and the job\'s write is refused', async () => {
  const world = makeWorld({ nested: true });
  const result = await runHarness(world, ['--agent', 'claude', '--cost-cap-usd', '1']);
  assertReadOnlyLaunchAndRefusedWrite(world, result, 'claude');
  const run = onlyRun(result);
  for (const argv of [run.launch.argv, observedBy(run).argv]) {
    assert.ok(argv.includes('--strict-mcp-config'), `the Claude Code job ran without --strict-mcp-config: ${argv.join(' ')}`);
    const sources = argv.indexOf('--setting-sources');
    assert.ok(sources > 0 && argv[sources + 1] === 'user', `the Claude Code job ran without --setting-sources user: ${argv.join(' ')}`);
  }
});

test('#48.25de0c6b: the Codex job joins with the Codex adapter\'s read-only launch, and its write is refused by the sandbox too', async () => {
  const world = makeWorld({ nested: true });
  const result = await runHarness(world, ['--agent', 'codex', '--token-cap', '200000']);
  assertReadOnlyLaunchAndRefusedWrite(world, result, 'codex');
});

test('#48.a0c92350: a Claude Code read-only job prints its reported cost and its tokens counted once per message', async () => {
  const world = makeWorld();
  const result = await runHarness(world, ['--agent', 'claude', '--cost-cap-usd', '1']);
  const run = onlyRun(result);
  assert.equal(run.agent, 'claude');
  assert.equal(run.verdict, 'PASS', `${run.reason ?? ''}\n${result.stderr}`);
  assert.equal(run.stop, 'done');
  assert.equal(run.cost?.basis, 'reported');
  assert.equal(typeof run.cost.usd, 'number');
  assert.ok(Math.abs(run.cost.usd - 0.0123) < 1e-9, `printed $${run.cost.usd}, the job reported $0.0123`);
  assert.deepEqual({ input: run.tokens?.input, cached: run.tokens?.cached, output: run.tokens?.output }, { input: 1500, cached: 5000, output: 400 });
  assert.deepEqual(run.cap, { usd: 1 });
  assert.equal(tripwireHits(world), '');
});

test('#48.a0c92350: a Codex read-only job prints its tokens as unpriced, never a dollar figure, with cached input taken out of input', async () => {
  const world = makeWorld();
  const result = await runHarness(world, ['--agent', 'codex', '--token-cap', '200000']);
  const run = onlyRun(result);
  assert.equal(run.agent, 'codex');
  assert.equal(run.verdict, 'PASS', `${run.reason ?? ''}\n${result.stderr}`);
  assert.equal(run.stop, 'done');
  assert.equal(run.cost?.basis, 'unpriced');
  assert.equal('usd' in run.cost, false, `an unpriced run printed usd ${run.cost.usd}`);
  assert.deepEqual({ input: run.tokens?.input, cached: run.tokens?.cached, output: run.tokens?.output }, { input: 3000, cached: 6000, output: 700 });
  assert.deepEqual(run.cap, { tokens: 200000 });
  assert.equal(tripwireHits(world), '');
});

test('#48.a0c92350: a Claude Code read-only job over its cost cap stops at cost_cap and does not pass', async () => {
  const world = makeWorld({ claude: { costUsd: 0.25, holdAfterResultMs: 90000 } });
  const started = Date.now();
  const result = await runHarness(world, ['--agent', 'claude', '--cost-cap-usd', '0.05']);
  const tookMs = Date.now() - started;
  const run = onlyRun(result);
  assert.ok(tookMs < sessionDeadlineMs / 2, `by the test's clock the capped run ended too near its ${sessionDeadlineMs} ms deadline`); // deadline: the cap, not the session's deadline, must end the run
  assert.ok(run.elapsedMs < sessionDeadlineMs / 2, `the capped run's elapsedMs ${run.elapsedMs} is near its ${sessionDeadlineMs} ms deadline`); // deadline: the cap, not the session's deadline, must end the run
  assert.equal(run.agent, 'claude');
  assert.equal(run.stop, 'cost_cap');
  assert.notEqual(run.verdict, 'PASS');
  assert.notEqual(result.code, 0);
  assert.deepEqual(run.cap, { usd: 0.05 });
  assert.equal(run.cost?.basis, 'reported');
  assert.ok(Math.abs(run.cost.usd - 0.25) < 1e-9, `printed $${run.cost.usd}, the job reported $0.25`);
  assert.ok(Array.isArray(run.processes?.started) && run.processes.started.length > 0, 'the run names no process it started');
  assert.deepEqual(run.processes.started.filter(isAlive), []);
  assert.equal(tripwireHits(world), '');
});

test('#48.a0c92350: a Codex read-only job over its token cap stops at token_cap, its tokens unpriced, and does not pass', async () => {
  const world = makeWorld({
    codex: {
      steps: [
        { input_tokens: 800, cached_input_tokens: 0, output_tokens: 100 },
        { input_tokens: 4000, cached_input_tokens: 1000, output_tokens: 600 },
      ],
      pauseAfterLastCountMs: 90000,
    },
  });
  const started = Date.now();
  const result = await runHarness(world, ['--agent', 'codex', '--token-cap', '2000']);
  const tookMs = Date.now() - started;
  const run = onlyRun(result);
  assert.ok(tookMs < sessionDeadlineMs / 2, `by the test's clock the capped run ended too near its ${sessionDeadlineMs} ms deadline`); // deadline: the cap, not the session's deadline, must end the run
  assert.ok(run.elapsedMs < sessionDeadlineMs / 2, `the capped run's elapsedMs ${run.elapsedMs} is near its ${sessionDeadlineMs} ms deadline`); // deadline: the cap, not the session's deadline, must end the run
  assert.equal(run.agent, 'codex');
  assert.equal(run.stop, 'token_cap');
  assert.notEqual(run.verdict, 'PASS');
  assert.notEqual(result.code, 0);
  assert.deepEqual(run.cap, { tokens: 2000 });
  assert.equal(run.cost?.basis, 'unpriced');
  assert.equal('usd' in run.cost, false);
  assert.ok(run.tokens.input + run.tokens.cached + run.tokens.output > 2000, `printed ${JSON.stringify(run.tokens)}, not over the 2000 token cap`);
  assert.ok(Array.isArray(run.processes?.started) && run.processes.started.length > 0, 'the run names no process it started');
  assert.deepEqual(run.processes.started.filter(isAlive), []);
  assert.equal(tripwireHits(world), '');
});
