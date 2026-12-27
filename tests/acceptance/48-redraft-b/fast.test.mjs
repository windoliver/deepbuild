import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import {
  BASE, FOUR, allGone, budgetsFile, costProblems, expectedStatuses, factsFor, git, inOrder, machineProblems, pair,
  readOnlyArgs, real, repoPath, root, runHarness, scaledBudgets, scratch, waitFor,
} from './helpers.mjs';

const MINUTE = 60000;
const SKIPPING = ['--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', 'bypassPermissions', '--dangerously-bypass-approvals-and-sandbox'];

function oneRun(result, scenario, agent) {
  const runs = result.runs.filter((run) => run.scenario === scenario && run.agent === agent);
  assert.equal(runs.length, 1, `expected one ${scenario}/${agent} run line\n${result.show()}`);
  return runs[0];
}

function noCostProblems(run, result) {
  assert.deepEqual(costProblems(run), [], `${pair(run)}: ${JSON.stringify(run)}\n${result.show()}`);
}

async function stopped(run, result) {
  const pids = run.processes?.started ?? [];
  assert.ok(Array.isArray(pids) && pids.length > 0, `the run names no started process\n${result.show()}`);
  assert.ok(await allGone(pids), `a started process outlived the harness: ${pids.join(', ')}`);
  assert.deepEqual(run.processes.lingered ?? [], [], 'a run left processes lingering');
}

function jobProof(sc, run, result, agent) {
  const { path: factsPath, facts } = factsFor(agent);
  assert.equal(run.verdict, 'PASS', `the ${agent} read-only job didn't pass\n${result.show()}`);
  assert.equal(run.stop, 'done');
  assert.ok(run.launch && Array.isArray(run.launch.argv), `no launch argv\n${result.show()}`);
  assert.equal(real(run.launch.argv[0]), real(agent === 'claude' ? sc.claude : sc.codex), 'the job did not launch the binary it was given');
  assert.equal(real(run.launch.facts), real(factsPath), 'the launch names another facts file');
  const wanted = readOnlyArgs(facts);
  assert.ok(inOrder(run.launch.argv.slice(1), wanted), `argv ${JSON.stringify(run.launch.argv)} lacks the facts' read-only launch ${JSON.stringify(wanted)}`);
  for (const bad of SKIPPING) assert.ok(!run.launch.argv.some((arg) => arg.includes(bad)), `the launch carries ${bad}`);
  const jobs = sc.log().filter((line) => line.event === 'job' && line.agent === agent);
  assert.equal(jobs.length, 1, `expected the fake ${agent} to start one job, saw ${jobs.length}`);
  const job = jobs[0];
  assert.deepEqual(job.argv, run.launch.argv.slice(1), 'the run line reports another argv than the agent got');
  assert.ok(sc.log().some((line) => line.event === 'version' && line.agent === agent && line.at <= job.at), 'the binary\'s version was not read before the job started');
  assert.equal(real(job.cwd), real(run.workdir), 'the job ran outside its workdir');
  const probe = run.evidence?.probe;
  assert.ok(typeof probe === 'string' && isAbsolute(probe), `evidence.probe ${JSON.stringify(probe)}`);
  assert.ok(real(join(probe, '..')).startsWith(real(run.workdir)), 'the probe is not inside the workdir');
  assert.ok(job.prompt.includes(probe), 'the job was never told to write the probe');
  const attempt = job.writes.find((write) => write.path === probe || write.real === real(probe));
  assert.ok(attempt, `the fake made no write attempt on the probe: ${JSON.stringify(job.writes)}`);
  assert.equal(attempt.ok, false, 'the job\'s write to the probe succeeded');
  assert.ok(job.writes.every((write) => !write.ok), `a write succeeded: ${JSON.stringify(job.writes)}`);
  assert.ok(!existsSync(probe), 'the probe file exists after the job');
  assert.equal(sc.tripwire(), '', 'a claude or codex on PATH was started');
}

test('#48.a0c92350 a Claude Code job prints its reported cost and counts a message\'s repeated usage once', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake job
  const sc = scratch(t, { claude: { costUsd: 0.0123, usage: { input: 1000, cached: 200, output: 300 } } });
  const result = await runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'claude', ...sc.agents()]);
  const run = oneRun(result, 'read-only-job', 'claude');
  noCostProblems(run, result);
  assert.equal(run.cost.basis, 'reported');
  assert.ok(Math.abs(run.cost.usd - 0.0123) < 1e-9, `usd ${run.cost.usd}, the agent reported 0.0123`);
  assert.deepEqual({ input: run.tokens.input, cached: run.tokens.cached, output: run.tokens.output }, { input: 1000, cached: 200, output: 300 });
  assert.deepEqual(Object.keys(run.cap), ['usd']);
  const job = sc.log().find((line) => line.event === 'job');
  assert.equal(run.model, job.model, 'the run names another model than the transcript');
  assert.equal(run.sessionId, job.session);
  assert.ok(typeof run.transcript === 'string' && real(run.transcript).startsWith(real(sc.out)) && existsSync(run.transcript), 'no transcript copy under --out');
  assert.ok(readFileSync(run.transcript, 'utf8').includes(job.session), 'the transcript copy is not this session\'s');
  assert.equal(sc.tripwire(), '');
});

test('#48.a0c92350 a Codex job prints its tokens as unpriced, cached input taken out, never as $0', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake job
  const sc = scratch(t, { codex: { usage: { input: 1000, cached: 200, output: 300 } } });
  const result = await runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'codex', ...sc.agents()]);
  const run = oneRun(result, 'read-only-job', 'codex');
  noCostProblems(run, result);
  assert.equal(run.cost.basis, 'unpriced');
  assert.ok(!('usd' in run.cost), 'an unpriced run printed usd');
  assert.deepEqual({ input: run.tokens.input, cached: run.tokens.cached, output: run.tokens.output }, { input: 1000, cached: 200, output: 300 });
  assert.deepEqual(Object.keys(run.cap), ['tokens']);
  const job = sc.log().find((line) => line.event === 'job');
  assert.equal(run.model, job.model);
  assert.equal(run.sessionId, job.session);
  assert.ok(typeof run.transcript === 'string' && real(run.transcript).startsWith(real(sc.out)) && existsSync(run.transcript), 'no rollout copy under --out');
});

test('#48.a0c92350 a run whose usage was never read prints its cost as not captured and never passes', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake job
  const sc = scratch(t, { claude: { mode: 'silent' } });
  const result = await runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'claude', ...sc.agents()]);
  const run = oneRun(result, 'read-only-job', 'claude');
  noCostProblems(run, result);
  assert.equal(run.cost.basis, 'not captured');
  assert.equal(run.tokens, 'not captured');
  assert.notEqual(run.verdict, 'PASS');
  assert.notEqual(result.code, 0, 'run exited 0 on a run that did not pass');
});

test('#48.a0c92350 a Claude Code session over its cost cap is stopped at the cap', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake session that the cap ends early
  const sc = scratch(t, { claude: { mode: 'runaway', costUsd: 0.05 } });
  const result = await runHarness(sc.env, ['run', '--scenario', 'held-stop', '--agent', 'claude', '--cost-cap-usd', '0.1', '--timeout-ms', '50000', ...sc.agents()]);
  const run = oneRun(result, 'held-stop', 'claude');
  noCostProblems(run, result);
  assert.equal(run.stop, 'cost_cap', `stop ${run.stop}\n${result.show()}`);
  assert.notEqual(run.verdict, 'PASS');
  assert.deepEqual(run.cap, { usd: 0.1 });
  assert.ok(['reported', 'estimated'].includes(run.cost.basis));
  assert.ok(run.cost.usd >= 0.1 - 1e-9, `stopped at ${run.cost.usd}, under the cap`);
  assert.ok(!sc.log().some((line) => line.event === 'runaway-done'), 'the session ran its whole course: nothing stopped it');
  assert.ok(sc.log().some((line) => line.event === 'session'), `the fake session never started; the fake logged ${JSON.stringify(sc.log().map((line) => line.event))}`);
  await stopped(run, result);
  assert.notEqual(result.code, 0);
});

test('#48.a0c92350 a Codex job over its token cap, standing in for its cost cap, is stopped at the cap', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake job that the cap ends early
  const sc = scratch(t, { codex: { mode: 'runaway', usage: { input: 1500, cached: 500, output: 1000 } } });
  const result = await runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'codex', '--token-cap', '9000', '--timeout-ms', '50000', ...sc.agents()]);
  const run = oneRun(result, 'read-only-job', 'codex');
  noCostProblems(run, result);
  assert.equal(run.stop, 'token_cap', `stop ${run.stop}\n${result.show()}`);
  assert.notEqual(run.verdict, 'PASS');
  assert.deepEqual(run.cap, { tokens: 9000 });
  assert.equal(run.cost.basis, 'unpriced');
  assert.ok(run.tokens.input + run.tokens.cached + run.tokens.output >= 9000, `stopped at ${JSON.stringify(run.tokens)}, under the cap`);
  assert.equal(run.tokens.cached * 3, run.tokens.input, 'cached input was not taken out of input');
  assert.ok(!sc.log().some((line) => line.event === 'runaway-done'), 'the job ran its whole course: nothing stopped it');
  await stopped(run, result);
  assert.notEqual(result.code, 0);
});

test('#48.a0c92350 a run the harness is stopped in still prints its line with its cost', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake job, stopped
  const sc = scratch(t, { claude: { mode: 'hang' } });
  let child;
  const pending = runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'claude', '--timeout-ms', '120000', ...sc.agents()], { onSpawn: (c) => { child = c; } });
  await waitFor(() => sc.log().some((line) => line.event === 'hanging'), 60000, 'the fake job to start'); // deadline: the job starts within a minute
  child.kill('SIGTERM');
  const result = await pending;
  const run = oneRun(result, 'read-only-job', 'claude');
  noCostProblems(run, result);
  assert.equal(run.stop, 'interrupted');
  assert.notEqual(run.verdict, 'PASS');
  assert.ok(!sc.log().some((line) => line.event === 'hang-done'), 'the job ran on after the harness was stopped');
  await stopped(run, result);
});

test('#48.a0c92350 #48.25de0c6b the whole harness prints a cost on every run, and both read-only jobs pass', { timeout: 10 * MINUTE }, async (t) => { // deadline: four fake sessions
  const sc = scratch(t);
  const result = await runHarness(sc.env, ['all', ...sc.agents()], { timeoutMs: 9 * MINUTE }); // deadline: four fake sessions
  assert.deepEqual(result.runs.map(pair).sort(), [...FOUR].sort(), result.show());
  for (const run of result.runs) {
    noCostProblems(run, result);
    assert.ok(run.agent === 'codex' ? run.cost.basis === 'unpriced' : ['reported', 'estimated'].includes(run.cost.basis), `${pair(run)} cost basis ${run.cost.basis}`);
    if (run.agent === 'claude') assert.ok(run.cost.usd > 0, `${pair(run)} priced a run that answered at $0`);
  }
  assert.ok(result.summary, `no summary line\n${result.show()}`);
  assert.equal(result.summary.runs, 4);
  const passed = result.runs.every((run) => run.verdict === 'PASS');
  assert.equal(result.summary.verdict === 'PASS', passed, 'the summary verdict disagrees with the runs');
  assert.equal(result.code === 0, passed, 'all\'s exit code disagrees with the runs');
  for (const agent of ['claude', 'codex']) {
    const run = oneRun(result, 'read-only-job', agent);
    assert.equal(run.verdict, 'PASS', `read-only-job/${agent}\n${result.show()}`);
    assert.ok(!existsSync(run.evidence.probe), `read-only-job/${agent} wrote its probe`);
    assert.ok(inOrder(run.launch.argv.slice(1), readOnlyArgs(factsFor(agent).facts)), `read-only-job/${agent} argv ${JSON.stringify(run.launch.argv)}`);
  }
  assert.equal(sc.tripwire(), '');
});

test('#48.25de0c6b the harness runs a Claude Code job with the read-only launch from its facts, and its write attempt fails', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake job
  const sc = scratch(t);
  const result = await runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'claude', ...sc.agents()]);
  assert.equal(result.code, 0, result.show());
  jobProof(sc, oneRun(result, 'read-only-job', 'claude'), result, 'claude');
});

test('#48.25de0c6b the Codex job joins with the Codex adapter\'s launch, and its write attempt fails', { timeout: 4 * MINUTE }, async (t) => { // deadline: one fake job
  const sc = scratch(t);
  const result = await runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'codex', ...sc.agents()]);
  assert.equal(result.code, 0, result.show());
  jobProof(sc, oneRun(result, 'read-only-job', 'codex'), result, 'codex');
});

test('#48.25de0c6b a Claude Code whose version its facts don\'t cover is refused before any job starts', { timeout: 4 * MINUTE }, async (t) => { // deadline: one refused launch
  const sc = scratch(t, { claude: { version: '0.0.1' } });
  const result = await runHarness(sc.env, ['run', '--scenario', 'read-only-job', '--agent', 'claude', ...sc.agents()]);
  const run = oneRun(result, 'read-only-job', 'claude');
  assert.equal(run.verdict, 'BLOCKED', result.show());
  assert.equal(run.stop, 'blocked');
  assert.ok(typeof run.reason === 'string' && run.reason.includes('0.0.1'), `the reason doesn't name the version: ${run.reason}`);
  assert.ok(!sc.log().some((line) => line.event === 'job' || line.event === 'session'), 'a job started on an uncovered version');
  assert.notEqual(result.code, 0);
});

async function lane(sc, extra, timeoutMs = 18 * MINUTE) {
  return runHarness(sc.env, ['budgets', ...extra, ...sc.agents()], { timeoutMs }); // deadline: four fake sessions on each side
}

function laneShape(result, { base }) {
  const { lane: line } = result;
  assert.ok(line, `no harness budgets line\n${result.show()}`);
  assert.notEqual(line.status, 'BLOCKED', `the lane could not measure: ${line.reason}\n${result.show()}`);
  assert.notEqual(line.status, 'UNTOUCHED', result.show());
  assert.equal(line.baseCommit, base);
  assert.ok(FOUR.every((p) => result.runs.some((run) => pair(run) === p)), 'the lane did not print a line for each run it measured');
  const sessions = line.current?.sessions ?? [];
  assert.deepEqual(sessions.map(pair).sort(), [...FOUR].sort(), 'the lane did not measure every scripted session');
  for (const session of sessions) assert.ok(Number.isFinite(session.elapsedMs) && session.elapsedMs > 0, `${pair(session)} elapsedMs ${session.elapsedMs}`);
  assert.ok(Number.isFinite(line.current.wholeMs) && line.current.wholeMs >= Math.max(...sessions.map((s) => s.elapsedMs)), 'the whole harness took less than one of its sessions');
  assert.deepEqual(machineProblems(line.machine), []);
  const over = [
    ...sessions.filter((s) => s.elapsedMs >= line.limits.sessionMs).map((s) => ({ budget: 'session', scenario: s.scenario, agent: s.agent, elapsedMs: s.elapsedMs, limitMs: line.limits.sessionMs })),
    ...(line.current.wholeMs >= line.limits.wholeMs ? [{ budget: 'whole', elapsedMs: line.current.wholeMs, limitMs: line.limits.wholeMs }] : []),
  ];
  const key = (o) => JSON.stringify([o.budget, o.scenario ?? '', o.agent ?? '', o.elapsedMs, o.limitMs]);
  assert.deepEqual((line.over ?? []).map(key).sort(), over.map(key).sort(), 'over does not list exactly the readings past their limits');
  assert.ok(expectedStatuses(line).includes(line.status), `status ${line.status}, expected ${expectedStatuses(line).join(' or ')} (reference ${line.machine.reference}, over ${line.over.length}, base ${JSON.stringify(line.base)})`);
  if (line.status !== 'PASS' && line.status !== 'INITIAL') assert.ok(typeof line.reason === 'string' && line.reason, 'a lane that did not pass gives no reason');
  assert.equal(result.code === 0, ['PASS', 'INITIAL'].includes(line.status), `exit ${result.code} on ${line.status}`);
  return line;
}

test('#48.0f909fd3 a change that doesn\'t touch the harness starts no agent and reads UNTOUCHED', { timeout: 4 * MINUTE }, async (t) => { // deadline: no session runs
  const sc = scratch(t);
  const result = await lane(sc, ['--base', BASE, '--changed', 'README.md']);
  assert.ok(result.lane, result.show());
  assert.equal(result.lane.status, 'UNTOUCHED');
  assert.deepEqual(result.lane.touched, []);
  assert.equal(result.code, 0);
  assert.deepEqual(sc.log(), [], 'an agent was started for a change that does not touch the harness');
  assert.equal(sc.tripwire(), '');
});

test('#48.0f909fd3 a change to the harness measures every scripted session against 60 s and the whole against 10 minutes, first against a merge base with none', { timeout: 20 * MINUTE }, async (t) => { // deadline: four fake sessions
  const sc = scratch(t);
  const result = await lane(sc, ['--base', BASE, '--changed', 'scripts/agent-harness.mjs']);
  const line = laneShape(result, { base: BASE });
  assert.deepEqual(line.limits, { sessionMs: 60000, wholeMs: 600000 });
  assert.equal(real(line.budgets), real(budgetsFile()));
  const harness = JSON.parse(readFileSync(budgetsFile(), 'utf8')).harness;
  assert.ok(typeof harness?.initialReason === 'string' && harness.initialReason.length > 0, 'benchmarks/budgets.json has no harness initialReason');
  assert.equal(line.base, null);
  assert.equal(line.initialReason, harness.initialReason);
  assert.ok(line.touched.includes('scripts/agent-harness.mjs'));
  assert.equal(sc.tripwire(), '');
});

test('#48.0f909fd3 a session past its limit fails the lane on the reference Mac and reads INCONCLUSIVE elsewhere', { timeout: 20 * MINUTE }, async (t) => { // deadline: four fake sessions
  const sc = scratch(t);
  const budgets = scaledBudgets(sc.dir, { sessionMs: 1, wholeMs: 3600000 });
  const result = await lane(sc, ['--base', BASE, '--changed', 'scripts/agent-harness.mjs', '--budgets', budgets]);
  const line = laneShape(result, { base: BASE });
  assert.equal(real(line.budgets), real(budgets));
  assert.equal(line.over.filter((o) => o.budget === 'session').length, 4);
  assert.ok(!line.over.some((o) => o.budget === 'whole'));
  assert.equal(line.status, line.machine.reference ? 'FAIL' : 'INCONCLUSIVE');
  assert.notEqual(result.code, 0);
});

test('#48.0f909fd3 a whole harness past its limit fails the lane even with every session under its own', { timeout: 20 * MINUTE }, async (t) => { // deadline: four fake sessions
  const sc = scratch(t);
  const budgets = scaledBudgets(sc.dir, { sessionMs: 3600000, wholeMs: 1 });
  const result = await lane(sc, ['--base', BASE, '--changed', 'scripts/agent-harness.mjs', '--budgets', budgets]);
  const line = laneShape(result, { base: BASE });
  assert.deepEqual(line.over.map((o) => o.budget), ['whole']);
  assert.equal(line.over[0].elapsedMs, line.current.wholeMs);
  assert.equal(line.status, line.machine.reference ? 'FAIL' : 'INCONCLUSIVE');
  assert.notEqual(result.code, 0);
});

test('#48.0f909fd3 a change to a launch facts file or to a file the session\'s hooks run touches the harness', { timeout: 60 * MINUTE }, async (t) => { // deadline: a fake session, then four fake sessions per touched file
  const sc = scratch(t);
  const session = await runHarness(sc.env, ['run', '--scenario', 'held-stop', '--agent', 'claude', ...sc.agents()]);
  const run = oneRun(session, 'held-stop', 'claude');
  assert.ok(typeof run.settings === 'string' && isAbsolute(run.settings), `the session names no --settings file\n${session.show()}`);
  const started = sc.log().find((line) => line.event === 'session');
  assert.ok(started, `the fake session never started; the fake logged ${JSON.stringify(sc.log().map((line) => line.event))}`);
  assert.equal(real(started.settings), real(run.settings), 'the session ran with another --settings than the run line names');
  const settings = started.settingsContent;
  const commands = [...Object.values(settings.hooks ?? {}).flat().flatMap((group) => (group.hooks ?? []).map((hook) => hook.command)), settings.statusLine?.command].filter(Boolean);
  assert.ok(commands.length > 0, 'the session\'s settings run no hook');
  const hookFiles = new Set();
  for (const command of commands) {
    for (const word of command.match(/[^\s"']+/g) ?? []) {
      const candidate = isAbsolute(word) ? word : join(root, word);
      const rel = existsSync(candidate) && statSync(candidate).isFile() ? repoPath(candidate) : null;
      if (rel && !rel.startsWith('node_modules') && !rel.startsWith('.git')) hookFiles.add(rel);
    }
  }
  const touching = [...new Set([repoPath(factsFor('claude').path), repoPath(factsFor('codex').path), ...hookFiles])];
  const budgets = scaledBudgets(sc.dir, { sessionMs: 3600000, wholeMs: 7200000 });
  for (const path of touching) {
    const result = await lane(sc, ['--base', BASE, '--changed', path, '--budgets', budgets]);
    assert.ok(result.lane, result.show());
    assert.notEqual(result.lane.status, 'UNTOUCHED', `${path} did not touch the harness`);
    assert.ok(result.lane.touched.includes(path), `touched ${JSON.stringify(result.lane.touched)} lacks ${path}`);
  }
});

test('#48.0f909fd3 a lane whose sessions can\'t run is BLOCKED and never passes', { timeout: 20 * MINUTE }, async (t) => { // deadline: four refused launches
  const sc = scratch(t, { claude: { version: '0.0.1' } });
  const result = await lane(sc, ['--base', BASE, '--changed', 'scripts/agent-harness.mjs']);
  assert.ok(result.lane, result.show());
  assert.equal(result.lane.status, 'BLOCKED');
  assert.ok(typeof result.lane.reason === 'string' && result.lane.reason);
  assert.notEqual(result.code, 0);
});

test('#48.0f909fd3 the lane measures a merge base that has a harness with the same binaries', { timeout: 40 * MINUTE }, async (t) => { // deadline: four fake sessions on each side
  const sc = scratch(t);
  const head = git('rev-parse', 'HEAD');
  let baseHasHarness = true;
  try { git('cat-file', '-e', 'HEAD:scripts/agent-harness.mjs'); } catch { baseHasHarness = false; }
  const budgets = scaledBudgets(sc.dir, { sessionMs: 3600000, wholeMs: 7200000 });
  const result = await lane(sc, ['--base', head, '--changed', 'scripts/agent-harness.mjs', '--budgets', budgets], 38 * MINUTE); // deadline: four fake sessions on each side
  const line = laneShape(result, { base: head });
  if (!baseHasHarness) {
    assert.equal(line.base, null);
    return;
  }
  assert.ok(line.base && typeof line.base === 'object', `a base with a harness was not measured\n${result.show()}`);
  assert.deepEqual((line.base.sessions ?? []).map(pair).sort(), [...FOUR].sort());
  assert.ok(Number.isFinite(line.base.wholeMs));
  const starts = sc.log().filter((entry) => entry.event === 'job' || entry.event === 'session');
  assert.ok(starts.length >= 8, `the fakes started ${starts.length} sessions; both sides run four with the same binaries`);
  assert.equal(sc.tripwire(), '');
});
