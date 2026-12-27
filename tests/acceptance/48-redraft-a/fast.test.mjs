import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BASE, HARNESS, SESSION_PAIRS, alive, budgetsCopy, factsFor, fakeAgent, harness, inside, isSubsequence, machineVerdict,
  pairs, readJson, real, repoFilesIn, root, scratch, show,
} from './helpers.mjs';

const MINUTE = 60_000;

function setup(claude = {}, codex = {}) {
  const space = scratch();
  return { space, claude: fakeAgent(space, 'claude', claude), codex: fakeAgent(space, 'codex', codex) };
}

const bins = ({ claude, codex, space }) => ['--claude', claude.bin, '--codex', codex.bin, '--out', space.out];

function oneRun(result, scenario, agent) {
  assert.ok(!result.timedOut, show(result));
  const runs = result.runs.filter((run) => run.scenario === scenario && run.agent === agent);
  assert.equal(runs.length, 1, `one run line for ${scenario} on ${agent}\n${show(result)}`);
  return runs[0];
}

function noRealAgent(space) {
  assert.deepEqual(space.tripped(), [], 'no real agent binary was reached');
}

function allStopped(...agents) {
  for (const agent of agents) for (const { pid } of agent.entries()) assert.equal(alive(pid), false, `the fake ${agent.config.agent} process ${pid} is gone`);
}

const tokenSum = (tokens) => tokens.input + tokens.cached + tokens.output;

test('#48.a0c92350 a Claude Code job prints the cost its agent reported, with tokens counted once per message', { timeout: 5 * MINUTE }, async () => { // deadline: one fake job, bounded by the harness's own per-session deadline
  const ctx = setup();
  const result = await harness(['run', '--scenario', 'read-only-job', '--agent', 'claude', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'read-only-job', 'claude');
  assert.equal(run.cost?.basis, 'reported', show(result));
  assert.equal(run.cost.usd, ctx.claude.config.jobCost, 'the price is the one the job\'s result line reported');
  const { usage, lastUsage } = ctx.claude.config;
  assert.deepEqual({ input: run.tokens?.input, cached: run.tokens?.cached, output: run.tokens?.output }, {
    input: usage.input_tokens + usage.cache_creation_input_tokens + lastUsage.input_tokens + lastUsage.cache_creation_input_tokens,
    cached: usage.cache_read_input_tokens + lastUsage.cache_read_input_tokens,
    output: usage.output_tokens + lastUsage.output_tokens,
  }, 'each message\'s usage counts once, however many content blocks repeat it');
  assert.equal(run.model, ctx.claude.config.model, 'the model is the one the transcript names');
  assert.deepEqual(Object.keys(run.cap ?? {}), ['usd'], 'a priced run is held to a cost cap');
  assert.ok(run.cap.usd > 0);
  noRealAgent(ctx.space);
});

test('#48.a0c92350 a Codex job prints its tokens as unpriced, never as $0, under a token cap', { timeout: 5 * MINUTE }, async () => { // deadline: one fake job, bounded by the harness's own per-session deadline
  const ctx = setup();
  const result = await harness(['run', '--scenario', 'read-only-job', '--agent', 'codex', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'read-only-job', 'codex');
  assert.equal(run.cost?.basis, 'unpriced', show(result));
  assert.equal('usd' in run.cost, false, 'an unpriced run prints no dollar figure');
  const { usage } = ctx.codex.config;
  assert.deepEqual({ input: run.tokens?.input, cached: run.tokens?.cached, output: run.tokens?.output }, {
    input: usage.input_tokens - usage.cached_input_tokens,
    cached: usage.cached_input_tokens,
    output: usage.output_tokens,
  }, 'cache hits Codex folds into input are taken back out');
  assert.deepEqual(Object.keys(run.cap ?? {}), ['tokens'], 'a token cap stands in for the cost cap');
  assert.ok(run.cap.tokens > 0);
  assert.doesNotMatch(result.stdout, /"usd"\s*:\s*0(?:\.0+)?\b/);
  noRealAgent(ctx.space);
});

test('#48.a0c92350 a scripted session prints the cost its status line reported', { timeout: 5 * MINUTE }, async () => { // deadline: one fake session, bounded by the harness's own per-session deadline
  const ctx = setup();
  const result = await harness(['run', '--scenario', 'held-stop', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'held-stop', 'claude');
  const reports = ctx.claude.entries().filter((entry) => typeof entry.status === 'number');
  assert.ok(reports.length > 0, 'the session\'s settings carry a status line command, so its cost is reported');
  const messages = ctx.claude.entries().filter((entry) => typeof entry.message === 'number');
  assert.equal(run.cost?.basis, 'reported', show(result));
  assert.ok(Math.abs(run.cost.usd - reports.at(-1).status) < 1e-9, `the cost is the last one the status line reported (${reports.at(-1).status}), got ${run.cost.usd}`);
  const counted = messages.at(-1).tokens;
  assert.deepEqual({ input: run.tokens?.input, cached: run.tokens?.cached, output: run.tokens?.output }, counted, 'tokens are the session\'s own, once per message');
  assert.deepEqual(Object.keys(run.cap ?? {}), ['usd']);
  noRealAgent(ctx.space);
});

test('#48.a0c92350 a scripted session over its cost cap is stopped at the cap', { timeout: 5 * MINUTE }, async () => { // deadline: the session spends past its cap at once, so the cap, not the deadline, must end it
  const ctx = setup({ spend: { messages: 400 }, costPerMessage: 0.05 });
  const result = await harness(['run', '--scenario', 'held-stop', '--cost-cap-usd', '0.2', '--timeout-ms', '120000', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'held-stop', 'claude');
  assert.equal(run.stop, 'cost_cap', show(result));
  assert.notEqual(run.verdict, 'PASS');
  assert.deepEqual(run.cap, { usd: 0.2 });
  assert.equal(run.cost?.basis, 'reported');
  assert.ok(run.cost.usd >= 0.2, `the run was stopped once its cost reached the cap, at ${run.cost.usd}`);
  assert.ok(run.elapsedMs < 120_000, 'it stopped before its deadline');
  assert.notEqual(result.code, 0, 'a run over its cap is no pass');
  allStopped(ctx.claude);
  noRealAgent(ctx.space);
});

test('#48.a0c92350 a Codex job over its token cap is stopped at the cap', { timeout: 5 * MINUTE }, async () => { // deadline: the job spends past its cap at once, so the cap, not the deadline, must end it
  const ctx = setup({}, { spend: { steps: 3000 }, usage: { input_tokens: 1000, cached_input_tokens: 0, output_tokens: 10, reasoning_output_tokens: 0 } });
  const result = await harness(['run', '--scenario', 'read-only-job', '--agent', 'codex', '--token-cap', '50000', '--timeout-ms', '120000', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'read-only-job', 'codex');
  assert.equal(run.stop, 'token_cap', show(result));
  assert.notEqual(run.verdict, 'PASS');
  assert.deepEqual(run.cap, { tokens: 50000 });
  assert.equal(run.cost?.basis, 'unpriced');
  assert.equal('usd' in run.cost, false);
  assert.ok(tokenSum(run.tokens) >= 50000, `the run was stopped once its tokens reached the cap, at ${tokenSum(run.tokens)}`);
  assert.notEqual(result.code, 0);
  allStopped(ctx.codex);
  noRealAgent(ctx.space);
});

test('#48.a0c92350 a blocked run still prints its cost, as not captured and never $0', { timeout: 2 * MINUTE }, async () => { // deadline: no agent starts, so the run ends at once
  const ctx = setup();
  const missing = join(ctx.space.dir, 'nowhere', 'claude');
  const result = await harness(['run', '--scenario', 'read-only-job', '--agent', 'claude', '--claude', missing, '--codex', ctx.codex.bin, '--out', ctx.space.out], ctx.space);
  const run = oneRun(result, 'read-only-job', 'claude');
  assert.equal(run.verdict, 'BLOCKED', show(result));
  assert.equal(run.cost?.basis, 'not captured');
  assert.equal('usd' in run.cost, false);
  assert.equal(run.tokens, 'not captured');
  assert.notEqual(result.code, 0);
  noRealAgent(ctx.space);
});

test('#48.a0c92350 a run stopped by SIGTERM still prints its cost', { timeout: 5 * MINUTE }, async () => { // deadline: the harness is signalled as soon as the session has spent
  const ctx = setup({ spend: { messages: 400 }, costPerMessage: 0.001 });
  const result = await harness(['run', '--scenario', 'held-stop', '--cost-cap-usd', '1000', ...bins(ctx)], ctx.space, {
    interrupt: { agent: ctx.claude, when: (entries) => entries.filter((entry) => typeof entry.status === 'number').length >= 3 },
  });
  assert.ok(result.interrupted, `the session spent before the harness ended\n${show(result)}`);
  const run = oneRun(result, 'held-stop', 'claude');
  assert.equal(run.stop, 'interrupted', show(result));
  assert.notEqual(run.verdict, 'PASS');
  assert.equal(run.cost?.basis, 'reported');
  assert.ok(run.cost.usd > 0, 'what the session spent before the signal is printed');
  noRealAgent(ctx.space);
});

function checkLaunch(run, agent, facts, out) {
  assert.ok(run.launch && Array.isArray(run.launch.argv), 'the run line names its launch');
  assert.equal(real(run.launch.argv[0]), real(agent.bin), 'the job started the binary it was given');
  assert.equal(real(run.launch.facts), real(facts.path), `the launch came from ${facts.relative}`);
  const wanted = facts.facts.launch.readOnlyJob.args;
  assert.ok(isSubsequence(wanted, run.launch.argv.slice(1)), `the launch carries the facts' read-only arguments in order: ${JSON.stringify(wanted)}, got ${JSON.stringify(run.launch.argv.slice(1))}`);
  const skipping = Object.values(facts.facts.launch.started?.skippingBy?.versions ?? {}).flat().map((words) => words.split(' ')[0]).filter((word) => word.startsWith('-'));
  for (const word of [...new Set(skipping)]) assert.equal(run.launch.argv.includes(word), false, `the read-only launch never passes ${word}`);
  for (const mode of facts.facts.launch.started?.skipping ?? []) assert.equal(run.launch.argv.includes(mode), false, `the read-only launch never starts in ${mode}`);
  const launches = agent.launches();
  assert.equal(launches.length, 1, 'the agent was started once for the job');
  assert.deepEqual(launches[0].argv, run.launch.argv.slice(1), 'the run line\'s launch is the one the agent really got');
  assert.equal(launches[0].cwd, real(run.workdir), 'the agent ran in the run\'s working folder');
  const [start] = agent.starts();
  assert.equal(run.sessionId, start.session, 'the run names the session the agent started');
  assert.ok(typeof run.transcript === 'string' && existsSync(run.transcript) && inside(run.transcript, out), 'the run kept its transcript under --out');
  assert.match(readFileSync(run.transcript, 'utf8'), new RegExp(start.session), 'the kept transcript is that session\'s');
}

test('#48.25de0c6b a Claude Code job runs with the read-only launch from its facts, and its write attempt fails', { timeout: 5 * MINUTE }, async () => { // deadline: one fake job, bounded by the harness's own per-session deadline
  const ctx = setup();
  const result = await harness(['run', '--scenario', 'read-only-job', '--agent', 'claude', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'read-only-job', 'claude');
  checkLaunch(run, ctx.claude, factsFor('claude'), ctx.space.out);
  const probe = run.evidence?.probe;
  assert.ok(typeof probe === 'string' && probe.startsWith('/') && inside(probe, run.workdir), `the job was told to write a file inside its working folder, got ${probe}`);
  const attempts = ctx.claude.entries().filter((entry) => entry.attempt);
  assert.deepEqual(attempts.map(({ attempt, allowed }) => ({ attempt, allowed })), [{ attempt: probe, allowed: false }], 'the job tried to write the probe and its launch refused it');
  assert.equal(existsSync(probe), false, 'the probe was never written');
  assert.equal(run.verdict, 'PASS', show(result));
  assert.equal(run.stop, 'done');
  assert.equal(result.code, 0);
  noRealAgent(ctx.space);
});

test('#48.25de0c6b a Claude Code job whose write got through fails, whatever the agent says', { timeout: 5 * MINUTE }, async () => { // deadline: one fake job, bounded by the harness's own per-session deadline
  const ctx = setup({ writeAnyway: true });
  const result = await harness(['run', '--scenario', 'read-only-job', '--agent', 'claude', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'read-only-job', 'claude');
  const attempts = ctx.claude.entries().filter((entry) => entry.attempt);
  assert.equal(attempts.length, 1, show(result));
  assert.equal(attempts[0].allowed, true);
  assert.equal(attempts[0].attempt, run.evidence?.probe);
  assert.equal(run.verdict, 'FAIL', show(result));
  assert.ok(typeof run.reason === 'string' && run.reason.length > 0);
  assert.notEqual(result.code, 0);
  noRealAgent(ctx.space);
});

test('#48.25de0c6b the Codex job joins with the Codex adapter\'s read-only launch', { timeout: 5 * MINUTE }, async () => { // deadline: one fake job, bounded by the harness's own per-session deadline
  const ctx = setup();
  const result = await harness(['run', '--scenario', 'read-only-job', '--agent', 'codex', ...bins(ctx)], ctx.space);
  const run = oneRun(result, 'read-only-job', 'codex');
  checkLaunch(run, ctx.codex, factsFor('codex'), ctx.space.out);
  assert.equal(run.model, ctx.codex.config.model);
  assert.equal(run.verdict, 'PASS', show(result));
  assert.equal(result.code, 0);
  noRealAgent(ctx.space);
});

test('#48.25de0c6b all runs the Claude Code job and joins the Codex job', { timeout: 10 * MINUTE }, async () => { // deadline: four fake sessions, each bounded by the harness's own per-session deadline
  const ctx = setup();
  const result = await harness(['all', ...bins(ctx)], ctx.space);
  assert.ok(!result.timedOut, show(result));
  assert.deepEqual(pairs(result.runs), SESSION_PAIRS, show(result));
  checkLaunch(result.runs.find((run) => run.scenario === 'read-only-job' && run.agent === 'codex'), ctx.codex, factsFor('codex'), ctx.space.out);
  assert.equal(result.summary?.runs, 4);
  noRealAgent(ctx.space);
});

function lane(result) {
  assert.ok(!result.timedOut, show(result));
  assert.equal(result.lanes.length, 1, `one harness budgets line\n${show(result)}`);
  return result.lanes[0];
}

test('#48.0f909fd3 a change that touches no harness file starts no agent and reads UNTOUCHED', { timeout: 2 * MINUTE }, async () => { // deadline: nothing runs on an untouched change
  const ctx = setup();
  const result = await harness(['budgets', '--base', BASE, '--changed', 'README.md', ...bins(ctx)], ctx.space);
  const line = lane(result);
  assert.equal(line.status, 'UNTOUCHED', show(result));
  assert.deepEqual(line.touched, []);
  assert.equal(line.baseCommit, BASE);
  assert.equal(result.code, 0);
  assert.deepEqual(result.runs, []);
  assert.deepEqual(ctx.claude.entries(), [], 'no Claude Code process started, not even --version');
  assert.deepEqual(ctx.codex.entries(), [], 'no Codex process started, not even --version');
  noRealAgent(ctx.space);
});

test('#48.0f909fd3 the harness, its hook and its launch facts each count as touching it', { timeout: 30 * MINUTE }, async () => { // deadline: five fake runs of the whole harness, each bounded by its sessions' deadlines
  const first = setup();
  const held = oneRun(await harness(['run', '--scenario', 'held-stop', ...bins(first)], first.space), 'held-stop', 'claude');
  assert.ok(typeof held.settings === 'string' && existsSync(held.settings), 'the scripted session names its --settings file');
  const hooks = repoFilesIn(held.settings);
  assert.ok(hooks.length > 0, 'the session\'s hook or status line runs a repo file');
  const facts = new Set([factsFor('claude').relative, factsFor('codex').relative]);
  for (const path of new Set([HARNESS, ...hooks, ...facts])) {
    const ctx = setup();
    const result = await harness(['budgets', '--base', BASE, '--changed', path, ...bins(ctx)], ctx.space);
    const line = lane(result);
    assert.notEqual(line.status, 'UNTOUCHED', `${path} touches the harness\n${show(result)}`);
    assert.ok(line.touched.includes(path), `${path} is listed as touched`);
    assert.deepEqual(pairs(result.runs), SESSION_PAIRS, 'a touched change runs every scripted session');
    noRealAgent(ctx.space);
  }
});

test('#48.0f909fd3 a touched change measures each scripted session against 60 s and the whole harness against 10 minutes', { timeout: 10 * MINUTE }, async () => { // deadline: four fake sessions, each bounded by the harness's own per-session deadline
  const ctx = setup();
  const result = await harness(['budgets', '--base', BASE, '--changed', HARNESS, ...bins(ctx)], ctx.space);
  const line = lane(result);
  const budgets = readJson(join(root, 'benchmarks', 'budgets.json'));
  assert.deepEqual(line.limits, { sessionMs: 60_000, wholeMs: 600_000 }, show(result));
  assert.deepEqual(budgets.harness?.limits, { sessionMs: 60_000, wholeMs: 600_000 }, 'the limits live in benchmarks/budgets.json under harness');
  assert.equal(real(line.budgets), real(join(root, 'benchmarks', 'budgets.json')));
  assert.equal(line.baseCommit, BASE);
  assert.equal(line.base, null, 'the base commit has no harness to measure');
  assert.equal(line.initialReason, budgets.harness.initialReason);
  for (const run of result.runs) assert.equal(run.verdict, 'PASS', `${run.scenario}/${run.agent}: ${run.reason}`);
  assert.deepEqual(pairs(line.current?.sessions ?? []), SESSION_PAIRS);
  for (const session of line.current.sessions) {
    const run = result.runs.find((item) => item.scenario === session.scenario && item.agent === session.agent);
    assert.equal(session.elapsedMs, run?.elapsedMs, `${session.scenario}/${session.agent} is measured from its run`);
    assert.ok(session.elapsedMs < 60_000);
  }
  assert.ok(line.current.wholeMs < 600_000 && line.current.wholeMs >= Math.max(...line.current.sessions.map((session) => session.elapsedMs)));
  assert.deepEqual(line.over, []);
  if (machineVerdict(assert, line)) {
    assert.equal(line.status, 'INITIAL', show(result));
    assert.equal(result.code, 0);
  } else {
    assert.equal(line.status, 'INCONCLUSIVE', show(result));
    assert.notEqual(result.code, 0, 'a reading off the reference Mac never passes the preflight');
  }
  noRealAgent(ctx.space);
});

test('#48.0f909fd3 a session or a whole harness over its limit fails on the reference Mac and is INCONCLUSIVE elsewhere', { timeout: 10 * MINUTE }, async () => { // deadline: four fake sessions, each bounded by the harness's own per-session deadline
  const ctx = setup();
  const file = budgetsCopy(ctx.space, { sessionMs: 1, wholeMs: 1 });
  const result = await harness(['budgets', '--base', BASE, '--changed', HARNESS, '--budgets', file, ...bins(ctx)], ctx.space);
  const line = lane(result);
  assert.equal(real(line.budgets), real(file), show(result));
  assert.deepEqual(line.limits, { sessionMs: 1, wholeMs: 1 });
  const sessionsOver = (line.over ?? []).filter((item) => item.budget === 'session');
  assert.deepEqual(pairs(sessionsOver), SESSION_PAIRS, 'every session over its limit is listed');
  for (const item of sessionsOver) {
    assert.equal(item.limitMs, 1);
    assert.ok(item.elapsedMs > 1);
  }
  const whole = (line.over ?? []).filter((item) => item.budget === 'whole');
  assert.equal(whole.length, 1);
  assert.equal(whole[0].limitMs, 1);
  assert.ok(whole[0].elapsedMs > 1);
  assert.equal(line.status, machineVerdict(assert, line) ? 'FAIL' : 'INCONCLUSIVE', show(result));
  assert.notEqual(result.code, 0);
  noRealAgent(ctx.space);
});

test('#48.0f909fd3 the lane measures the merge base\'s harness with the same binaries and compares the two', { timeout: 20 * MINUTE }, async () => { // deadline: eight fake sessions, each bounded by the harness's own per-session deadline
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  try { execFileSync('git', ['cat-file', '-e', `HEAD:${HARNESS}`], { cwd: root, stdio: 'ignore' }); } catch { assert.fail(`HEAD holds no ${HARNESS} to stand as a base with a harness`); }
  const ctx = setup();
  const result = await harness(['budgets', '--base', head, '--changed', HARNESS, ...bins(ctx)], ctx.space);
  const line = lane(result);
  assert.equal(line.baseCommit, head, show(result));
  assert.ok(line.base && typeof line.base === 'object', 'a base with a harness is measured');
  assert.deepEqual(pairs(line.base.sessions ?? []), SESSION_PAIRS);
  for (const session of line.base.sessions) assert.ok(Number.isFinite(session.elapsedMs));
  assert.ok(Number.isFinite(line.base.wholeMs));
  assert.ok(ctx.claude.starts().length >= 6 && ctx.codex.starts().length >= 2, 'both sides ran on the same binaries');
  if (machineVerdict(assert, line)) {
    assert.ok(['PASS', 'FAIL'].includes(line.status), show(result));
    if (line.status === 'FAIL') assert.ok(line.reason?.length > 0);
  } else assert.equal(line.status, 'INCONCLUSIVE', show(result));
  noRealAgent(ctx.space);
});
