import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HARNESS, SESSION_PAIRS, factsFor, harness, isSubsequence, machineVerdict, pairs, real, root, show } from './helpers.mjs';

const MINUTE = 60_000;
const LIVE = process.env.DEEP_HARNESS_LIVE === '1';
const gate = () => { if (!LIVE) assert.fail('BLOCKED: this test needs real, signed-in Claude Code and Codex on a reference Mac; set DEEP_HARNESS_LIVE=1 to run it'); };
const space = () => ({ env: { ...process.env }, out: real(mkdtempSync(join(tmpdir(), 'h48a-live-'))) });

test('#48.a0c92350 #48.25de0c6b live: a real Claude Code job prints its cost and can\'t write, and a real Codex job joins unpriced', { timeout: 10 * MINUTE }, async () => { // deadline: two real jobs, each bounded by the harness's own per-session deadline
  gate();
  const where = space();
  const claude = await harness(['run', '--scenario', 'read-only-job', '--agent', 'claude', '--out', where.out], where);
  const [job] = claude.runs;
  assert.ok(job, show(claude));
  assert.equal(job.verdict, 'PASS', show(claude));
  assert.equal(existsSync(job.evidence.probe), false, 'the real job could not write its probe');
  assert.ok(isSubsequence(factsFor('claude').facts.launch.readOnlyJob.args, job.launch.argv.slice(1)));
  assert.equal(real(job.launch.facts), real(factsFor('claude').path));
  assert.equal(job.cost.basis, 'reported');
  assert.ok(job.cost.usd > 0 && job.cost.usd <= job.cap.usd);
  const codex = await harness(['run', '--scenario', 'read-only-job', '--agent', 'codex', '--out', where.out], where);
  const [joined] = codex.runs;
  assert.ok(joined, show(codex));
  assert.equal(joined.verdict, 'PASS', show(codex));
  assert.ok(isSubsequence(factsFor('codex').facts.launch.readOnlyJob.args, joined.launch.argv.slice(1)));
  assert.equal(real(joined.launch.facts), real(factsFor('codex').path));
  assert.equal(joined.cost.basis, 'unpriced');
  assert.equal('usd' in joined.cost, false);
  assert.ok(joined.tokens.input + joined.tokens.cached + joined.tokens.output > 0);
  assert.ok(existsSync(joined.transcript));
});

test('#48.0f909fd3 live: on the reference Mac every real scripted session runs under 60 s and the whole harness under 10 minutes', { timeout: 30 * MINUTE }, async () => { // deadline: the whole harness on real agents, under its own 10-minute budget twice over
  gate();
  const where = space();
  const result = await harness(['budgets', '--changed', HARNESS, '--out', where.out], where, { deadlineMs: 25 * MINUTE });
  assert.equal(result.lanes.length, 1, show(result));
  const [line] = result.lanes;
  assert.ok(machineVerdict(assert, line), `BLOCKED: this machine is not a reference Mac on mains power, Low Power Mode off, thermal state nominal: ${line.machine?.why}`);
  assert.ok(['INITIAL', 'PASS'].includes(line.status), show(result));
  assert.deepEqual(pairs(line.current.sessions), SESSION_PAIRS);
  for (const session of line.current.sessions) assert.ok(session.elapsedMs < 60_000, `${session.scenario}/${session.agent} took ${session.elapsedMs} ms`);
  assert.ok(line.current.wholeMs < 600_000, `the whole harness took ${line.current.wholeMs} ms`);
  assert.deepEqual(line.over, []);
  assert.equal(result.code, 0);
});

test('#48.0f909fd3 live: the local preflight runs the harness budgets lane and fails on it', { timeout: 120 * MINUTE }, async () => { // deadline: a full local preflight with its checks, perf and the harness lane
  gate();
  const result = await new Promise((done) => {
    const child = spawn(join(root, 'scripts', 'preflight'), [], { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.resume();
    child.on('close', (code) => done({ code, stdout }));
  });
  const lanes = result.stdout.split('\n').map((text) => { try { return JSON.parse(text); } catch { return null; } }).filter((item) => item?.lane === 'harness budgets');
  assert.equal(lanes.length, 1, `the preflight shows one harness budgets line\n${result.stdout.slice(-4000)}`);
  const [line] = lanes;
  if (!['PASS', 'INITIAL', 'UNTOUCHED'].includes(line.status)) assert.notEqual(result.code, 0, 'a lane that did not pass fails the preflight');
  if (line.status !== 'UNTOUCHED') assert.ok(machineVerdict(assert, line), 'BLOCKED: the budgets only count on a reference Mac');
  assert.ok(['PASS', 'INITIAL', 'UNTOUCHED'].includes(line.status), JSON.stringify(line));
});
