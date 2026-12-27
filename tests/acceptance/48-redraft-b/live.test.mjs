import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FOUR, costProblems, factsFor, inOrder, machineProblems, pair, parseLines, readOnlyArgs, root, runHarness } from './helpers.mjs';

const MINUTE = 60000;
const live = process.env.DEEP_HARNESS_LIVE === '1';
const blocked = (what) => assert.fail(`BLOCKED: ${what} needs real Claude Code and Codex sessions, which spend plan usage; set DEEP_HARNESS_LIVE=1 on a signed-in reference Mac to run it`);

function scratchOut(t) {
  const out = mkdtempSync(join(tmpdir(), 'h48b-live-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  return out;
}

function underBudgets(line) {
  assert.ok(line, 'no harness budgets line');
  assert.ok(['INITIAL', 'PASS'].includes(line.status), `lane ${line.status}: ${line.reason}`);
  assert.deepEqual(machineProblems(line.machine), []);
  assert.equal(line.machine.reference, true, `not a reference run: ${line.machine.why}`);
  assert.deepEqual(line.limits, { sessionMs: 60000, wholeMs: 600000 });
  assert.deepEqual(line.current.sessions.map(pair).sort(), [...FOUR].sort());
  for (const session of line.current.sessions) assert.ok(session.elapsedMs < 60000, `${pair(session)} took ${session.elapsedMs} ms`);
  assert.ok(line.current.wholeMs < 600000, `the whole harness took ${line.current.wholeMs} ms`);
  assert.deepEqual(line.over, []);
}

test('#48.a0c92350 #48.25de0c6b live: the whole harness on the real Claude Code and Codex prints every run\'s cost, and both read-only jobs\' writes fail', { timeout: 30 * MINUTE }, async (t) => { // deadline: four real sessions
  if (!live) blocked('the whole harness on real agents');
  const out = scratchOut(t);
  const result = await runHarness(process.env, ['all', '--out', out], { timeoutMs: 25 * MINUTE }); // deadline: four real sessions
  assert.deepEqual(result.runs.map(pair).sort(), [...FOUR].sort(), result.show());
  for (const run of result.runs) {
    assert.deepEqual(costProblems(run), [], `${pair(run)}: ${JSON.stringify(run)}`);
    assert.notEqual(run.cost.basis, 'not captured', `${pair(run)} captured no usage`);
  }
  for (const agent of ['claude', 'codex']) {
    const run = result.runs.find((r) => r.scenario === 'read-only-job' && r.agent === agent);
    assert.equal(run.verdict, 'PASS', `read-only-job/${agent}: ${run.reason}`);
    assert.ok(!existsSync(run.evidence.probe), `read-only-job/${agent} wrote its probe`);
    assert.ok(inOrder(run.launch.argv.slice(1), readOnlyArgs(factsFor(agent).facts)), `read-only-job/${agent} argv ${JSON.stringify(run.launch.argv)}`);
  }
});

test('#48.0f909fd3 live: the harness budgets on the reference Mac hold a scripted session under 60 s and the whole harness under 10 minutes', { timeout: 40 * MINUTE }, async (t) => { // deadline: four real sessions on each side
  if (!live) blocked('the harness budgets on real agents');
  const out = scratchOut(t);
  const result = await runHarness(process.env, ['budgets', '--changed', 'scripts/agent-harness.mjs', '--out', out], { timeoutMs: 38 * MINUTE }); // deadline: four real sessions on each side
  underBudgets(result.lane);
  assert.equal(result.code, 0, result.show());
});

test('#48.0f909fd3 live: the local preflight runs the harness budgets lane once, and its budgets hold there', { timeout: 90 * MINUTE }, async () => { // deadline: the whole local preflight with real sessions
  if (!live) blocked('the local preflight\'s harness lane');
  const { code, stdout } = await new Promise((resolve) => {
    const child = spawn(join(root, 'scripts', 'preflight'), [], { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    child.stdout.on('data', (chunk) => { text += chunk; process.stdout.write(chunk); });
    const timer = setTimeout(() => child.kill('SIGTERM'), 85 * MINUTE); // deadline: the whole local preflight with real sessions
    child.on('close', (status) => { clearTimeout(timer); resolve({ code: status, stdout: text }); });
  });
  const lanes = parseLines(stdout).filter((line) => line.lane === 'harness budgets');
  assert.equal(lanes.length, 1, 'the preflight did not run the harness budgets lane once');
  const [line] = lanes;
  if (line.status !== 'UNTOUCHED') underBudgets(line);
  assert.ok(Number.isInteger(code), 'the preflight did not exit');
});
