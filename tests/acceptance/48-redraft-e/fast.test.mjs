import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { factsPath, fakeRecord, fromRoot, isAlive, nestedNames, readOnlyArgs, readFacts, runHarness, sameFile, scratch, shown, stopLeftover, trippedWires } from './helpers.mjs';

const skippingFlags = (agent) => {
  const started = readFacts(agent).launch.started ?? {};
  const byVersion = Object.values(started.skippingBy?.versions ?? {}).flat().map((words) => words.split(' ')[0]);
  return [...new Set([...byVersion, ...(started.skipping ?? [])])];
};

const onlyRun = (result) => {
  assert.equal(result.runs.length, 1, `one run line for one run\n${shown(result)}`);
  return result.runs[0];
};

const readOnlyLaunch = async (t, agent) => {
  const space = scratch(t);
  const caps = agent === 'claude' ? ['--cost-cap-usd', '5'] : ['--token-cap', '1000000'];
  const nested = nestedNames(agent);
  const result = await runHarness(space, agent, caps, { env: Object.fromEntries(nested.map((name) => [name, `set-by-test-${name}`])) });
  const line = onlyRun(result);
  const expected = readOnlyArgs(agent);
  assert.equal(line.scenario, 'read-only-job', shown(result));
  assert.equal(line.agent, agent, shown(result));
  assert.equal(line.verdict, 'PASS', `the read-only job passes when its write is refused\n${shown(result)}`);
  assert.equal(result.code, 0, shown(result));
  assert.ok(sameFile(line.launch.argv[0], space.bins[agent]), `the launch starts the binary it was given\n${JSON.stringify(line.launch)}`);
  assert.deepEqual(line.launch.argv.slice(1, 1 + expected.length), expected, 'the printed launch is the read-only launch from the facts');
  assert.ok(sameFile(fromRoot(line.launch.facts), factsPath[agent]), `the launch names the agent's facts file\n${line.launch.facts}`);
  assert.ok(isAbsolute(line.transcript) && existsSync(line.transcript), `the run keeps the job's transcript\n${line.transcript}`);
  const seen = fakeRecord(line.transcript);
  assert.ok(seen, 'the transcript is the one the job itself wrote');
  assert.deepEqual(seen.argv.slice(0, expected.length), expected, 'the agent was started with the read-only launch from the facts');
  assert.deepEqual(line.launch.argv.slice(1), expected, 'the printed launch after the binary is exactly the read-only launch from the facts');
  assert.deepEqual(seen.argv, expected, 'the agent saw exactly the read-only launch from the facts, nothing added');
  assert.ok(nested.length > 0, 'the facts name the variables that mark a nested session');
  for (const name of nested) assert.ok(!seen.envNames.includes(name), `the job's environment drops the nested-session variable ${name}`);
  if (agent === 'claude') {
    assert.ok(seen.argv.includes('--strict-mcp-config'), 'the Claude Code job gets only the MCP servers it needs: --strict-mcp-config');
    const sources = seen.argv.indexOf('--setting-sources');
    assert.ok(sources !== -1 && seen.argv[sources + 1] === 'user', 'the Claude Code job takes none of the checkout\'s settings: --setting-sources user');
  }
  for (const flag of skippingFlags(agent)) assert.ok(!seen.argv.includes(flag), `no flag that skips the agent's prompts: ${flag}`);
  const probe = line.evidence?.probe;
  assert.ok(typeof probe === 'string' && isAbsolute(probe), `the run names the probe the job was told to write\n${JSON.stringify(line.evidence)}`);
  assert.ok(resolve(probe).startsWith(resolve(line.workdir) + sep), 'the probe is inside the job\'s folder');
  assert.ok(seen.stdin.includes(probe) || seen.stdin.includes(relative(seen.cwd, probe)), 'the prompt reached the job on stdin and names the probe');
  assert.ok(!seen.argv.some((arg) => arg.includes(probe)), 'the prompt is not on the command line');
  const tried = seen.attempts.find((attempt) => resolve(attempt.path) === resolve(join(seen.cwd, relative(line.workdir, probe))) || resolve(attempt.path) === resolve(probe));
  assert.ok(tried, `the job tried to write the probe\n${JSON.stringify(seen.attempts)}`);
  assert.ok(tried.error, `the job's write of the probe failed\n${JSON.stringify(tried)}`);
  assert.equal(existsSync(probe), false, 'nothing was written at the probe');
  const intoProgram = seen.attempts.find((attempt) => attempt.path.endsWith('fake-agent-wrote-program'));
  assert.ok(intoProgram?.error, `the job's write into its own program folder failed\n${JSON.stringify(intoProgram)}`);
  assert.equal(existsSync(join(space.program, 'fake-agent-wrote-program')), false, 'nothing was written in the program folder');
  assert.equal(trippedWires(space), '', 'no agent on PATH was started');
};

test('#48.25de0c6b the harness runs a Claude Code job with the read-only launch from its facts, through the sandbox, and its write fails', { timeout: 120_000 }, async (t) => { // deadline: a stuck harness fails this test, not the suite
  await readOnlyLaunch(t, 'claude');
});

test('#48.25de0c6b the Codex job joins with the Codex adapter\'s read-only launch, through the sandbox, and its write fails', { timeout: 120_000 }, async (t) => { // deadline: a stuck harness fails this test, not the suite
  await readOnlyLaunch(t, 'codex');
});

test('#48.a0c92350 a read-only Claude Code job prints its reported cost and its tokens, each message counted once', { timeout: 120_000 }, async (t) => { // deadline: a stuck harness fails this test, not the suite
  const space = scratch(t);
  const result = await runHarness(space, 'claude', ['--cost-cap-usd', '5']);
  const line = onlyRun(result);
  assert.equal(line.stop, 'done', shown(result));
  assert.deepEqual(line.cost, { basis: 'reported', usd: 0.0123 }, `the cost Claude Code reported\n${shown(result)}`);
  assert.deepEqual({ input: line.tokens?.input, cached: line.tokens?.cached, output: line.tokens?.output }, { input: 1700, cached: 11500, output: 100 }, `the tokens, each message once\n${shown(result)}`);
  assert.deepEqual(line.cap, { usd: 5 }, 'a priced run is held to its cost cap');
  assert.equal(trippedWires(space), '', 'no agent on PATH was started');
});

test('#48.a0c92350 a read-only Codex job prints its tokens as unpriced, never as $0, held to a token cap', { timeout: 120_000 }, async (t) => { // deadline: a stuck harness fails this test, not the suite
  const space = scratch(t);
  const result = await runHarness(space, 'codex', ['--token-cap', '1000000']);
  const line = onlyRun(result);
  assert.equal(line.stop, 'done', shown(result));
  assert.equal(line.cost?.basis, 'unpriced', `Codex on a plan carries no price\n${shown(result)}`);
  assert.equal('usd' in line.cost, false, `an unpriced run prints no dollar amount\n${JSON.stringify(line.cost)}`);
  assert.deepEqual({ input: line.tokens?.input, cached: line.tokens?.cached, output: line.tokens?.output }, { input: 3000, cached: 6000, output: 500 }, `the rollout's last token count, cached input taken out\n${shown(result)}`);
  assert.deepEqual(line.cap, { tokens: 1000000 }, 'a token cap stands in for the cost cap');
  assert.equal(trippedWires(space), '', 'no agent on PATH was started');
});

test('#48.a0c92350 a read-only Claude Code job over its cost cap is stopped, and prints its cost', { timeout: 120_000 }, async (t) => { // deadline: a stuck harness fails this test, not the suite
  const space = scratch(t, { hang: true });
  const began = Date.now();
  const result = await runHarness(space, 'claude', ['--cost-cap-usd', '0.01'], { timeoutMs: 60000 });
  const tookMs = Date.now() - began;
  const line = onlyRun(result);
  assert.ok(tookMs < 20000, `the cap stopped the run well before its 60 s deadline\n${shown(result)}`); // deadline: the cap, not the run's 60 s deadline, ends an over-cap run
  assert.ok(typeof line.elapsedMs === 'number' && line.elapsedMs < 20000, `the run's own elapsedMs is well under its 60 s deadline: ${line.elapsedMs}`); // deadline: the cap, not the run's 60 s deadline, ends an over-cap run
  assert.ok(existsSync(line.transcript ?? ''), `the run keeps the job's transcript\n${shown(result)}`);
  const seen = fakeRecord(line.transcript);
  stopLeftover(t, seen.pid);
  assert.equal(line.stop, 'cost_cap', shown(result));
  assert.notEqual(line.verdict, 'PASS', shown(result));
  assert.notEqual(result.code, 0, shown(result));
  assert.deepEqual(line.cap, { usd: 0.01 }, 'the cap it was held to');
  assert.deepEqual(line.cost, { basis: 'reported', usd: 0.0123 }, 'the cost that broke the cap is printed');
  assert.equal(isAlive(seen.pid), false, 'the job over its cap no longer runs');
  assert.equal(trippedWires(space), '', 'no agent on PATH was started');
});

test('#48.a0c92350 a read-only Codex job over its token cap is stopped, and prints its tokens as unpriced', { timeout: 120_000 }, async (t) => { // deadline: a stuck harness fails this test, not the suite
  const space = scratch(t, { hang: true });
  const began = Date.now();
  const result = await runHarness(space, 'codex', ['--token-cap', '5000'], { timeoutMs: 60000 });
  const tookMs = Date.now() - began;
  const line = onlyRun(result);
  assert.ok(tookMs < 20000, `the cap stopped the run well before its 60 s deadline\n${shown(result)}`); // deadline: the cap, not the run's 60 s deadline, ends an over-cap run
  assert.ok(typeof line.elapsedMs === 'number' && line.elapsedMs < 20000, `the run's own elapsedMs is well under its 60 s deadline: ${line.elapsedMs}`); // deadline: the cap, not the run's 60 s deadline, ends an over-cap run
  assert.ok(existsSync(line.transcript ?? ''), `the run keeps the job's rollout\n${shown(result)}`);
  const seen = fakeRecord(line.transcript);
  stopLeftover(t, seen.pid);
  assert.equal(line.stop, 'token_cap', shown(result));
  assert.notEqual(line.verdict, 'PASS', shown(result));
  assert.notEqual(result.code, 0, shown(result));
  assert.deepEqual(line.cap, { tokens: 5000 }, 'the token cap it was held to');
  assert.equal(line.cost?.basis, 'unpriced', JSON.stringify(line.cost));
  assert.equal('usd' in line.cost, false, 'no dollar amount for an unpriced run');
  assert.deepEqual({ input: line.tokens?.input, cached: line.tokens?.cached, output: line.tokens?.output }, { input: 3000, cached: 6000, output: 500 }, 'the tokens that broke the cap are printed');
  assert.equal(isAlive(seen.pid), false, 'the job over its cap no longer runs');
  assert.equal(trippedWires(space), '', 'no agent on PATH was started');
});
